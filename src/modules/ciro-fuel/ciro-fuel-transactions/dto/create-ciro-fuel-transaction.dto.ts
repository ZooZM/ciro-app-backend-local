import {
  IsEnum,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsNumber,
  Min,
} from 'class-validator';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';

/** Built from an accepted payment verification; not an HTTP body. */
export class CreateCiroFuelTransactionDto {
  @IsNumber()
  @Min(0)
  amountPaid: number;

  @IsInt()
  @Min(1)
  amountHalalas: number;

  @IsNumber()
  @Min(0)
  amountRefueled: number;

  @IsMongoId()
  @IsNotEmpty()
  station: string;

  @IsMongoId()
  @IsNotEmpty()
  car: string;

  @IsMongoId()
  @IsNotEmpty()
  driver: string;

  @IsMongoId()
  @IsNotEmpty()
  owner: string;

  @IsMongoId()
  @IsNotEmpty()
  paymentVerification: string;

  @IsEnum(FuelTypes)
  fuelType: FuelTypes;
}
