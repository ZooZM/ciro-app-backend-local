import { IsNumber, IsPositive, Max } from 'class-validator';
import { FuelTypes } from '../enum/fuel-types-enum';

/** SAR per liter. Three decimals at most, the precision `money.util.ts` uses. */
const PRICE_FORMAT = { maxDecimalPlaces: 3, allowNaN: false };
const MAX_PRICE_PER_LITER = 100;

export class UpdateFuelPricesDto implements Record<FuelTypes, number> {
  @IsNumber(PRICE_FORMAT)
  @IsPositive()
  @Max(MAX_PRICE_PER_LITER)
  gasoline_91!: number;

  @IsNumber(PRICE_FORMAT)
  @IsPositive()
  @Max(MAX_PRICE_PER_LITER)
  gasoline_95!: number;

  @IsNumber(PRICE_FORMAT)
  @IsPositive()
  @Max(MAX_PRICE_PER_LITER)
  gasoline_98!: number;

  @IsNumber(PRICE_FORMAT)
  @IsPositive()
  @Max(MAX_PRICE_PER_LITER)
  diesel!: number;

  @IsNumber(PRICE_FORMAT)
  @IsPositive()
  @Max(MAX_PRICE_PER_LITER)
  kerosene!: number;
}
