import { PartialType } from '@nestjs/mapped-types';
import { UpdateCarDto } from './update-car.dto';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  DEVICE_ID_MAX_LENGTH,
  DEVICE_ID_PATTERN,
} from '../consts/car.constants';

export class AdminUpdateCarDto extends PartialType(UpdateCarDto) {
  @IsBoolean()
  @IsOptional()
  isGpsEnabled?: boolean;

  @IsString()
  @IsNotEmpty()
  @MaxLength(DEVICE_ID_MAX_LENGTH)
  @Matches(DEVICE_ID_PATTERN)
  @IsOptional()
  gpsId?: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(DEVICE_ID_MAX_LENGTH)
  @Matches(DEVICE_ID_PATTERN)
  @IsOptional()
  nfcId?: string;
}
