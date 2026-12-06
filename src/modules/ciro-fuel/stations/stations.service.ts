import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateStationDto } from './dto/create-station.dto';
import { UpdateStationDto } from './dto/update-station.dto';
import { StationsRepository, StationUpdate } from './stations.repository';
import { EARTH_RADIUS } from '../../../common/consts/geo.consts';
import { Location, StationLean } from './schemas/station.schema';
import { CursorQuery, Page } from '../common/pagination';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';
import { rethrowDuplicateKey } from '../common/errors';

const MIN_DISTANCE_METERS = 10;
// $centerSphere takes radians: 10 meters / Earth radius in meters.
const MIN_DISTANCE_BETWEEN_STATIONS = MIN_DISTANCE_METERS / EARTH_RADIUS;

const STATIONS_CACHE = 'stations';
const STATIONS_CACHE_TTL_SECONDS = 10 * 60;

export const STATION_NOT_FOUND = 'Station not found';
export const STATION_ALREADY_EXISTS =
  'A station with this name and address already exists';
export const NO_STATION_NEARBY = `No active station within ${MIN_DISTANCE_METERS} meters of this location`;
export const STATION_TOO_CLOSE = `A station already exists within ${MIN_DISTANCE_METERS} meters of this location`;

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
    if (!station) throw new NotFoundException(STATION_NOT_FOUND);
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

  /** The nearest active station within 10 meters; 404 when there is none. */
  async findNearbyStation(lng: number, lat: number): Promise<StationLean> {
    const station = await this.stationsRepository.findNearestActive(
      lng,
      lat,
      MIN_DISTANCE_METERS,
    );

    if (!station) {
      throw new NotFoundException(NO_STATION_NEARBY);
    }

    return station;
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
    if (!station) throw new NotFoundException(STATION_NOT_FOUND);

    await this.cache.invalidate(STATIONS_CACHE);
    return station;
  }

  /**
   * Soft delete (`isActive: false`): payment verifications keep referencing
   * the station, so the document is never removed.
   */
  async remove(id: string): Promise<StationLean> {
    const station = await this.stationsRepository.deactivate(id);
    if (!station) throw new NotFoundException(STATION_NOT_FOUND);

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
    if (nearby) throw new ConflictException(STATION_TOO_CLOSE);
  }
}

function toLocation(lng: number, lat: number): Location {
  return { type: 'Point', coordinates: [lng, lat] };
}
