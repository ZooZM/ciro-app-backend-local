import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
} from 'class-validator';

export const OWNER_DRIVERS_MAX = 100;

export class CreateOwnerDriversDto {
  @IsMongoId()
  @IsNotEmpty()
  owner: string;

  @IsOptional()
  @IsArray()
  // Bounds the per-driver existence checks in OwnerDriversService.
  @ArrayMaxSize(OWNER_DRIVERS_MAX)
  @ArrayUnique()
  @IsMongoId({ each: true })
  drivers?: string[];
}
