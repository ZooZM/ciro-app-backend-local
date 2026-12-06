import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import {
  STATION_ADDRESS_MAX_LENGTH,
  STATION_NAME_MAX_LENGTH,
} from './create-station.dto';

/** Moving a station needs both coordinates, so `lat` and `lng` come as a pair. */
const hasCoordinates = (dto: UpdateStationDto): boolean =>
  dto.lat !== undefined || dto.lng !== undefined;

/** Every field is optional; only the given ones change. */
export class UpdateStationDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(STATION_NAME_MAX_LENGTH)
  name?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(STATION_ADDRESS_MAX_LENGTH)
  address?: string;

  @ValidateIf(hasCoordinates)
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number;

  @ValidateIf(hasCoordinates)
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(FuelTypes, { each: true })
  fuelTypes?: FuelTypes[];

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
