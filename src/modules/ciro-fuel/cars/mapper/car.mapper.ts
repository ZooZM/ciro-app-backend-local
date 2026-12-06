import { Types } from 'mongoose';
import { User } from 'src/modules/users/schemas/user.schema';
import {
  CarSummaryResponseDto,
  CarResponseDto,
  PopulatedCarResponseDto,
  PopulatedUserResponseDto,
} from '../interface/car-response.dto';
import { Car } from '../schemas/car.schema';
import { toIdString } from '../../mapper.utils';
import { OwnershipCategory } from '../enum/ownership-category.enum';

export class CarMapper {
  static toResponseDto(entity: Car): CarResponseDto {
    return {
      id: toIdString(entity._id),
      model: entity.model,
      brand: entity.brand,
      licensePlate: entity.licensePlate,
      vehicleCategory: entity.vehicleCategory,
      fuelType: entity.fuelType,
      lifeTimeKilometers: entity.lifeTimeKilometers,
      tankCapacity: entity.tankCapacity,
      ownershipCategory: entity.ownershipCategory ?? OwnershipCategory.PRIVATE,
      image: entity.image,
      isActive: entity.isActive,
      driverIds: entity.drivers?.map(toIdString) ?? [],
      ownerId: toIdString(entity.owner),
      isGpsEnabled: entity.isGpsEnabled,
      gpsId: entity.gpsId,
      nfcId: entity.nfcId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toPopulatedResponseDto(entity: Car): PopulatedCarResponseDto {
    const drivers = entity.drivers ?? [];
    return {
      id: toIdString(entity._id),
      model: entity.model,
      brand: entity.brand,
      licensePlate: entity.licensePlate,
      vehicleCategory: entity.vehicleCategory,
      fuelType: entity.fuelType,
      lifeTimeKilometers: entity.lifeTimeKilometers,
      tankCapacity: entity.tankCapacity,
      ownershipCategory: entity.ownershipCategory ?? OwnershipCategory.PRIVATE,
      image: entity.image,
      isActive: entity.isActive,
      isGpsEnabled: entity.isGpsEnabled,
      gpsId: entity.gpsId,
      nfcId: entity.nfcId,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      owner: this.toPopulatedUserResponseDto(entity.owner),
      drivers: drivers.map((driver) => this.toPopulatedUserResponseDto(driver)),
    };
  }

  static toPopulatedUserResponseDto(
    user: User | Types.ObjectId,
  ): PopulatedUserResponseDto {
    if (user instanceof Types.ObjectId) {
      return { id: user.toHexString() };
    }

    return {
      id: toIdString(user._id),
      name: user.name,
      avatarUrl: user.avatarUrl,
      username: user.username,
    };
  }

  static toCarSummaryResponseDto(
    entity: Car | Types.ObjectId | Partial<Car>,
  ): CarSummaryResponseDto {
    if (entity instanceof Types.ObjectId) {
      return { id: entity.toHexString() };
    }
    if (!entity._id) {
      throw new TypeError('Expected a populated car with an _id');
    }

    return {
      id: toIdString(entity._id),
      model: entity.model,
      brand: entity.brand,
      licensePlate: entity.licensePlate,
      vehicleCategory: entity.vehicleCategory,
      fuelType: entity.fuelType,
      lifeTimeKilometers: entity.lifeTimeKilometers,
      tankCapacity: entity.tankCapacity,
      ownershipCategory: entity.ownershipCategory,
      image: entity.image,
      isActive: entity.isActive,
    };
  }
}
