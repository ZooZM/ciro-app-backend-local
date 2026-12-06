import { PartialType } from '@nestjs/mapped-types';
import { UpdateCarDto } from './update-car.dto';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AdminUpdateCarDto extends PartialType(UpdateCarDto) {
  @IsBoolean()
  @IsOptional()
  isGpsEnabled?: boolean;

  @IsString()
  @IsNotEmpty()
  @IsOptional()
  gpsId?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @IsOptional()
  nfcId?: string;
}
