import { StationResponseDto } from '../interface/station-response.dto';
import { Station } from '../schemas/station.schema';

export class StationMapper {
  static toResponseDto(entity: Station): StationResponseDto {
    return {
      id: entity._id.toString(),
      name: entity.name,
      location: entity.location,
      fuelTypes: entity.fuelTypes,
      address: entity.address,
      isActive: entity.isActive,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toResponseDtos(entities: Station[]): StationResponseDto[] {
    return entities.map((entity) => this.toResponseDto(entity));
  }
}
