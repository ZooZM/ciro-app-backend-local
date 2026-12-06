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
