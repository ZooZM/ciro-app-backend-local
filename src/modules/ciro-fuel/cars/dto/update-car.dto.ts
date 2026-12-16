import { OmitType, PartialType } from '@nestjs/mapped-types';
import { CreateCarDto } from './create-car.dto';

// `owner` changes only through the car-ownerships transfer route.
export class UpdateCarDto extends PartialType(
  OmitType(CreateCarDto, ['owner'] as const),
) {}
