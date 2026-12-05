import {
  OwnerDriversResponseDto,
  PopulatedOwnerDriversResponseDto,
} from '../interface/owner-drivers-response.dto';
import { OwnerDrivers } from '../schemas/owner-drivers.schema';
import { CarMapper } from '../../cars/mapper/car.mapper';
import { toIdString } from '../../mapper.utils';

export class OwnerDriversMapper {
  static toResponseDto(entity: OwnerDrivers): OwnerDriversResponseDto {
    return {
      id: toIdString(entity._id),
      ownerId: toIdString(entity.owner),
      driverIds: entity.drivers?.map(toIdString) ?? [],
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toPopulatedResponseDto(
    entity: OwnerDrivers,
  ): PopulatedOwnerDriversResponseDto {
    return {
      id: toIdString(entity._id),
      owner: CarMapper.toPopulatedUserResponseDto(entity.owner),
      drivers: (entity.drivers ?? []).map((driver) =>
        CarMapper.toPopulatedUserResponseDto(driver),
      ),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
