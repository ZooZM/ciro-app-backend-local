import { IsMongoId, IsNotEmpty } from 'class-validator';

/** The inviting owner is the caller, taken from the token. */
export class CreateDriverInvitationDto {
  @IsMongoId()
  @IsNotEmpty()
  driver: string;

  @IsMongoId()
  @IsNotEmpty()
  car: string;
}
