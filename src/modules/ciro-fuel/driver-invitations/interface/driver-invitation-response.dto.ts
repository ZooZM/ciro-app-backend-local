import { DriverInvitationStatus } from '../enum/driver-invitation-status.enum';
import {
  CarSummaryResponseDto,
  PopulatedUserResponseDto,
} from '../../cars/interface/car-response.dto';

export interface DriverInvitationResponseDto {
  id: string;
  ownerId: string;
  driverId: string;
  carId: string;
  status: DriverInvitationStatus;
  /** The batch it was sent in, when that batch has a `maxAccepted` limit. */
  batchId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PopulatedDriverInvitationResponseDto extends Omit<
  DriverInvitationResponseDto,
  'carId'
> {
  car: CarSummaryResponseDto;
  /** Set on `/received`. */
  owner?: PopulatedUserResponseDto;
  /** Set on `/sent`. */
  driver?: PopulatedUserResponseDto;
}

export interface DriverInvitationBatchResponseDto {
  /** Null when no limit was given: the invitations are independent. */
  batchId: string | null;
  maxAccepted: number | null;
  invitations: DriverInvitationResponseDto[];
}
