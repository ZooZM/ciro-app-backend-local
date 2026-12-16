import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateDashboardBeforeDto {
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
  @MaxLength(256)
  dashboardQrValue?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  ocrRaw?: string;
}
