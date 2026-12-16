import { CarsService } from '../cars/cars.service';
import { CarOwnershipsService } from '../car-ownerships/car-ownerships.service';
import { OwnerDriversService } from '../owner-drivers/owner-drivers.service';
import { DriverInvitationsService } from '../driver-invitations/driver-invitations.service';
import { CiroFuelTransactionsService } from '../ciro-fuel-transactions/ciro-fuel-transactions.service';
import { createResourceGuard } from './resource-access.guard';

/** B-03: who may read or change which record. */
export const CarMemberGuard = createResourceGuard({
  service: CarsService,
  method: 'findById',
  fields: ['owner', 'drivers'],
});
export const CarOwnerGuard = createResourceGuard({
  service: CarsService,
  method: 'findById',
  fields: ['owner'],
});
/** `/cars/:carId/...` routes. */
export const CarOwnerByCarIdGuard = createResourceGuard({
  service: CarsService,
  method: 'findById',
  param: 'carId',
  fields: ['owner'],
});
export const OwnershipRecordGuard = createResourceGuard({
  service: CarOwnershipsService,
  method: 'findById',
  fields: ['owner'],
});
export const OwnerDriversRecordGuard = createResourceGuard({
  service: OwnerDriversService,
  method: 'findOne',
  fields: ['owner'],
});
export const InvitationPartyGuard = createResourceGuard({
  service: DriverInvitationsService,
  method: 'findOne',
  fields: ['owner', 'driver'],
});
export const InvitationOwnerGuard = createResourceGuard({
  service: DriverInvitationsService,
  method: 'findOne',
  fields: ['owner'],
});
export const InvitationDriverGuard = createResourceGuard({
  service: DriverInvitationsService,
  method: 'findOne',
  fields: ['driver'],
});
export const TransactionPartyGuard = createResourceGuard({
  service: CiroFuelTransactionsService,
  method: 'findById',
  fields: ['owner', 'driver'],
});
