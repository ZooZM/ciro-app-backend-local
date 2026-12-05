import { IsMongoId, IsNotEmpty } from 'class-validator';

export class AddOwnerDriverDto {
  @IsMongoId()
  @IsNotEmpty()
  driver: string;
}
