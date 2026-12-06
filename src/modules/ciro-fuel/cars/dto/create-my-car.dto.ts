import { OmitType } from '@nestjs/mapped-types';
import { CreateCarDto } from './create-car.dto';

/** User-facing create: the owner is the caller, taken from the token. */
export class CreateMyCarDto extends OmitType(CreateCarDto, [
  'owner',
] as const) {}
