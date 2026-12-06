import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateStationDto } from './dto/create-station.dto';
import { UpdateStationDto } from './dto/update-station.dto';
import { StationsRepository } from './stations.repository';
import { EARTH_RADIUS } from '../../../common/consts/geo.consts';
import { Location } from './schemas/station.schema';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';

// 10 meters / Earth radius in meters
const MIN_DISTANCE_METERS = 10;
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

@Injectable()
export class StationsService {
  constructor(private readonly stationsRepository: StationsRepository) {}

  async create(createStationDto: CreateStationDto) {
    const { lat, lng, ...rest } = createStationDto;

    if (
      await this.stationsRepository.existsNear(
        lng,
        lat,
        MIN_DISTANCE_BETWEEN_STATIONS,
      )
    ) {
      throw new ConflictException(
        `A station already exists within ${MIN_DISTANCE_METERS} meters of this location`,
      );
    }

    const location: Location = {
      type: 'Point',
      coordinates: [lng, lat],
    };

    return this.stationsRepository.create({ ...rest, location });
  }

  findAll() {
    return this.stationsRepository.find({});
  }

  findById(id: string) {
    return this.stationsRepository.findOne({ _id: id });
  }

  /**
   * The nearest **active** station within the radius. Throws 404
   * `FUEL_NO_STATION_NEARBY` when none is near, and 409 `FUEL_STATION_INACTIVE`
   * when only inactive ones are.
   */
  async findNearbyStation(lng: number, lat: number) {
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
        `No station exists within ${radiusMeters} meters of this location`,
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

  // TODO: what if the location is a bit different
  update(id: string, updateStationDto: UpdateStationDto) {
    return this.stationsRepository.findOneAndUpdate(
      { _id: id },
      updateStationDto,
    );
  }

  remove(id: string) {
    return this.stationsRepository.remove(id);
  }
}
