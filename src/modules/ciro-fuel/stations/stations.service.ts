import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateStationDto } from './dto/create-station.dto';
import { UpdateStationDto } from './dto/update-station.dto';
import { StationsRepository, StationUpdate } from './stations.repository';
import { EARTH_RADIUS } from '../../../common/consts/geo.consts';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';
import { Location, StationLean } from './schemas/station.schema';
import { CursorQuery, Page } from '../common/pagination';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';
import { rethrowDuplicateKey } from '../common/errors';

const MIN_DISTANCE_METERS = 10;
// $centerSphere takes radians: 10 meters / Earth radius in meters.
const MIN_DISTANCE_BETWEEN_STATIONS = MIN_DISTANCE_METERS / EARTH_RADIUS;

/** How close a driver must be to a station to start a session (B-10). */
function stationRadiusMeters(): number {
  const value = Number(process.env.CIRO_FUEL_STATION_RADIUS_M);
  return Number.isFinite(value) && value > 0 ? value : 75;
}

function distanceMeters(
  a: { lng: number; lat: number },
  b: { lng: number; lat: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

const STATIONS_CACHE = 'stations';
const STATIONS_CACHE_TTL_SECONDS = 10 * 60;

export const STATION_NOT_FOUND = 'Station not found';
export const STATION_ALREADY_EXISTS =
  'A station with this name and address already exists';
export const noStationNearby = (radiusMeters: number) =>
  `No station exists within ${radiusMeters} meters of this location`;
export const STATION_TOO_CLOSE = `A station already exists within ${MIN_DISTANCE_METERS} meters of this location`;

function stationNotFound() {
  return fuelException(
    NotFoundException,
    FuelErrorCode.NOT_FOUND,
    STATION_NOT_FOUND,
  );
}

/**
 * Reads of single stations and list pages are cached in Redis. Every write
 * goes through this service and invalidates the whole namespace after the
 * database write succeeds, so a cached page is never older than the last
 * write. Geo lookups (`findNearbyStation`) are not cached.
 */
@Injectable()
export class StationsService {
  constructor(
    private readonly stationsRepository: StationsRepository,
    private readonly cache: CiroFuelCacheService,
  ) {}

  async create(createStationDto: CreateStationDto) {
    const { lat, lng, ...rest } = createStationDto;

    // Check-then-insert can race with a concurrent create at the same spot.
    // Accepted: this is an admin-only route, and a duplicate name+address
    // is still caught by the unique index.
    await this.assertNoStationNear(lng, lat);

    try {
      const station = await this.stationsRepository.create({
        ...rest,
        location: toLocation(lng, lat),
      });
      await this.cache.invalidate(STATIONS_CACHE);
      return station;
    } catch (error) {
      rethrowDuplicateKey(error, STATION_ALREADY_EXISTS);
    }
  }

  /** Active stations only, unless `includeInactive` (admin list). */
  findPage(
    query: CursorQuery,
    includeInactive = false,
  ): Promise<Page<StationLean>> {
    const key = [
      'page',
      includeInactive ? 'all' : 'active',
      query.limit ?? 'default',
      query.cursor ?? 'first',
    ].join(':');

    return this.cache.getOrLoad(
      STATIONS_CACHE,
      key,
      STATIONS_CACHE_TTL_SECONDS,
      () => this.stationsRepository.findPage(query, includeInactive),
    );
  }

  async findById(id: string): Promise<StationLean> {
    const station = await this.cache.getOrLoad(
      STATIONS_CACHE,
      `id:${id}`,
      STATIONS_CACHE_TTL_SECONDS,
      () => this.stationsRepository.findLeanById(id),
    );
    if (!station) throw stationNotFound();
    return station;
  }

  /**
   * Straight from the database, for payment decisions (a station's fuel
   * types decide whether a fueling is accepted), so a lost cache
   * invalidation can never affect money. Null when missing.
   */
  findByIdUncached(id: string): Promise<StationLean | null> {
    return this.stationsRepository.findLeanById(id);
  }

  /**
   * The nearest **active** station within the radius (B-10). Throws 404
   * `FUEL_NO_STATION_NEARBY` when none is near, and 409 `FUEL_STATION_INACTIVE`
   * when only inactive ones are. Not cached.
   */
  async findNearbyStation(lng: number, lat: number): Promise<StationLean> {
    const radiusMeters = stationRadiusMeters();
    const candidates = await this.stationsRepository.findWithin(
      lng,
      lat,
      radiusMeters / EARTH_RADIUS,
    );

    const here = { lng, lat };
    const byDistance = candidates
      .map((station) => ({
        station,
        distance: distanceMeters(here, {
          lng: station.location.coordinates[0],
          lat: station.location.coordinates[1],
        }),
      }))
      .filter((c) => c.distance <= radiusMeters)
      .sort((x, y) => x.distance - y.distance);

    if (byDistance.length === 0) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NO_STATION_NEARBY,
        noStationNearby(radiusMeters),
      );
    }
    const active = byDistance.find((c) => c.station.isActive !== false);
    if (!active) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.STATION_INACTIVE,
        'Station is not active',
      );
    }
    return active.station;
  }

  async update(
    id: string,
    updateStationDto: UpdateStationDto,
  ): Promise<StationLean> {
    const { lat, lng, ...rest } = updateStationDto;
    const set: StationUpdate = { ...rest };

    // The DTO only lets lat and lng through together.
    if (lat !== undefined && lng !== undefined) {
      await this.assertNoStationNear(lng, lat, id);
      set.location = toLocation(lng, lat);
    }

    let station: StationLean | null;
    try {
      station = await this.stationsRepository.update(id, set);
    } catch (error) {
      rethrowDuplicateKey(error, STATION_ALREADY_EXISTS);
    }
    if (!station) throw stationNotFound();

    await this.cache.invalidate(STATIONS_CACHE);
    return station;
  }

  /**
   * Soft delete (`isActive: false`): payment verifications keep referencing
   * the station, so the document is never removed.
   */
  async remove(id: string): Promise<StationLean> {
    const station = await this.stationsRepository.deactivate(id);
    if (!station) throw stationNotFound();

    await this.cache.invalidate(STATIONS_CACHE);
    return station;
  }

  private async assertNoStationNear(
    lng: number,
    lat: number,
    excludeId?: string,
  ): Promise<void> {
    const nearby = await this.stationsRepository.existsNear(
      lng,
      lat,
      MIN_DISTANCE_BETWEEN_STATIONS,
      excludeId,
    );
    if (nearby) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.CONFLICT,
        STATION_TOO_CLOSE,
      );
    }
  }
}

function toLocation(lng: number, lat: number): Location {
  return { type: 'Point', coordinates: [lng, lat] };
}
