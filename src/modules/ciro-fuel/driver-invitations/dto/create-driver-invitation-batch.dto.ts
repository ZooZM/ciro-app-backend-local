import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsOptional,
  Min,
} from 'class-validator';
import { DRIVER_INVITATION_BATCH_MAX } from '../consts/driver-invitation.constants';

/**
 * Invites several drivers to one car. With `maxAccepted`, only the first
 * `maxAccepted` drivers to accept join the car; the other invitations then
 * expire. Without it, every invitation can be accepted.
 */
export class CreateDriverInvitationBatchDto {
  @IsMongoId()
  @IsNotEmpty()
  car: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DRIVER_INVITATION_BATCH_MAX)
  @IsMongoId({ each: true })
  drivers: string[];

  /** At most `drivers.length`; checked by the service. */
  @IsOptional()
  @IsInt()
  @Min(1)
  maxAccepted?: number;
}
