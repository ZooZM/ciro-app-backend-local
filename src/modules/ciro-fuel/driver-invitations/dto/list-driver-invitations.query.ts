import { IsEnum, IsOptional } from 'class-validator';
import { CursorQueryDto } from '../../common/pagination';
import { DriverInvitationStatus } from '../enum/driver-invitation-status.enum';

/** Cursor page of invitations, optionally only those with one status. */
export class ListDriverInvitationsQuery extends CursorQueryDto {
  @IsOptional()
  @IsEnum(DriverInvitationStatus)
  status?: DriverInvitationStatus;
}
