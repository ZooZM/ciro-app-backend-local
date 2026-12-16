import { Transform } from 'class-transformer';
import { IsMongoId, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import {
  OWNERSHIP_CATEGORY_MAX_LENGTH,
  trimCategory,
} from '../schema/car-ownership.schema';

export class CreateCarOwnershipDto {
  @IsMongoId()
  @IsNotEmpty()
  owner: string;

  @IsMongoId()
  @IsNotEmpty()
  car: string;

  /** Free text chosen by the owner, e.g. "private" or "work car". */
  @Transform(trimCategory)
  @IsString()
  @IsNotEmpty()
  @MaxLength(OWNERSHIP_CATEGORY_MAX_LENGTH)
  category: string;
}
