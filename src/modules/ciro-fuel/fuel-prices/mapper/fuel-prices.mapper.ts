import { FuelPricesResponseDto } from '../interface/fuel-prices-response.dto';
import { FuelPrices } from '../schemas/fuel-prices.schema';

export class FuelPricesMapper {
  static toResponseDto(entity: FuelPrices): FuelPricesResponseDto {
    return {
      id: entity._id,
      gasoline_91: entity.gasoline_91,
      gasoline_95: entity.gasoline_95,
      gasoline_98: entity.gasoline_98,
      diesel: entity.diesel,
      kerosene: entity.kerosene,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
