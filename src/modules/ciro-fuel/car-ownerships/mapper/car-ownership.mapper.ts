import {
  CarOwnershipResponseDto,
  PopulatedCarOwnershipResponseDto,
} from '../interface/car-ownership-response.dto';
import { CarOwnership } from '../schema/car-ownership.schema';
import { CarMapper } from '../../cars/mapper/car.mapper';
import { toIdString } from '../../mapper.utils';

export class CarOwnershipMapper {
  static toResponseDto(entity: CarOwnership): CarOwnershipResponseDto {
    return {
      id: toIdString(entity._id),
      ownerId: toIdString(entity.owner),
      carId: toIdString(entity.car),
      category: entity.category,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toPopulatedResponseDto(
    entity: CarOwnership,
  ): PopulatedCarOwnershipResponseDto {
    return {
      id: toIdString(entity._id),
      owner: CarMapper.toPopulatedUserResponseDto(entity.owner),
      car: CarMapper.toCarSummaryResponseDto(entity.car),
      category: entity.category,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
