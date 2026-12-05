import { IsMongoId, IsNotEmpty } from 'class-validator';

export class CreateDriverInvitationDto {
  @IsMongoId()
  @IsNotEmpty()
  owner: string;

  @IsMongoId()
  @IsNotEmpty()
  driver: string;

  @IsMongoId()
  @IsNotEmpty()
  car: string;
}
