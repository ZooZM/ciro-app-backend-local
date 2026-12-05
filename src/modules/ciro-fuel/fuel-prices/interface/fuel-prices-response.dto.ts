import { FuelTypes } from '../enum/fuel-types-enum';

export interface FuelPricesResponseDto extends Record<FuelTypes, number> {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}
