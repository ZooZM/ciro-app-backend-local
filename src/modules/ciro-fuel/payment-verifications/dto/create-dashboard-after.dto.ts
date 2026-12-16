import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateDashboardAfterDto {
  /**
   * The tank level before fueling, in liters. It decides the tank-space check
   * (FUEL_VOLUME_EXCEEDS_TANK_SPACE). Capped like the car tankCapacity.
   * Required unless the driver requested manual verification.
   */
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(500)
  currentTankLevelLiters?: number;

  // B-01: readings the app extracted from the photo, kept for audit.
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_999_999)
  odometerKm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_500)
  distanceToEmptyKm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  ocrRaw?: string;
}
