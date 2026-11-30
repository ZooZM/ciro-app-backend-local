import { Station } from '../schemas/station.schema';

export class StationMapper {
  static toDto(entity: Station) {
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

  static toDtosList(list: Station[]) {
    return list.map((entity) => this.toDto(entity));
  }
}
