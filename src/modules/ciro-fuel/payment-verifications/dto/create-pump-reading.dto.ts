import { Type } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';

/**
 * Readings the app extracted from the pump photo. All four are required
 * unless the driver requested manual verification; the service checks that.
 */
export class CreatePumpReadingDto {
  @IsOptional()
  @IsEnum(FuelTypes)
  fuelType?: FuelTypes;

  // Matches the car tankCapacity maximum.
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(500)
  liters?: number;

  // Prices are compared in thousandths (money.util toMilliUnits).
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  unitPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(100000)
  totalAmount?: number;

  // B-01: the raw OCR text, kept for audit.
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  ocrRaw?: string;
}
