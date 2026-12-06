import { Type } from 'class-transformer';
import { IsNumber, IsOptional, Max, Min } from 'class-validator';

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
}
