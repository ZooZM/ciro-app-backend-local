import { Type } from 'class-transformer';
import { IsNumber, Min } from 'class-validator';

export class CreateDashboardAfterDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  currentTankLevelLiters: number;
}
