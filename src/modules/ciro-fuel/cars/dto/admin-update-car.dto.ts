import { PartialType } from '@nestjs/mapped-types';
import { UpdateCarDto } from './update-car.dto';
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

  // `nfcId` is inherited from CreateCarDto (B-26): owners can set it too.
}
