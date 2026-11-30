import { FuelPrices } from '../schemas/fuel-prices.schmea';

export class FuelPricesMapper {
  static toDto(entity: FuelPrices) {
    return {
      id: entity._id.toString(),
      gasoline_91: entity.gasoline_91,
      gasoline_95: entity.gasoline_95,
      gasoline_98: entity.gasoline_98,
      diesel: entity.diesel,
      kerosene: entity.kerosene,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toDtosList(list: FuelPrices[]) {
    return list.map((entity) => this.toDto(entity));
  }
}
