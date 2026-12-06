import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';

export const STATION_NAME_MAX_LENGTH = 200;
export const STATION_ADDRESS_MAX_LENGTH = 500;

export class CreateStationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(STATION_NAME_MAX_LENGTH)
  name: string;

  @IsNumber()
  @Min(-90)
  @Max(90)
  lat: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(FuelTypes, { each: true })
  fuelTypes: FuelTypes[];

  @IsString()
  @IsNotEmpty()
  @MaxLength(STATION_ADDRESS_MAX_LENGTH)
  address: string;
}
