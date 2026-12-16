import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CarOwnershipsService } from './car-ownerships.service';
import { CarOwnershipsController } from './car-ownerships.controller';
import {
  CarOwnership,
  CarOwnershipSchema,
} from './schema/car-ownership.schema';
import { CarOwnershipsRepository } from './car-ownerships.repository';
import { UsersModule } from '../../users/users.module';
import { Car, CarSchema } from '../cars/schemas/car.schema';
import {
  DriverInvitation,
  DriverInvitationSchema,
} from '../driver-invitations/schemas/driver-invitation.schema';
import {
  OwnerDrivers,
  OwnerDriversSchema,
} from '../owner-drivers/schemas/owner-drivers.schema';
import {
  CarTransferRequest,
  CarTransferRequestSchema,
} from './transfer-requests/schemas/car-transfer-request.schema';
import { CarTransferRequestsRepository } from './transfer-requests/car-transfer-requests.repository';
import { CarTransferRequestsService } from './transfer-requests/car-transfer-requests.service';

@Module({
  imports: [
    UsersModule,
    // Car, DriverInvitation and OwnerDrivers models are registered directly,
    // not through their modules: CarsModule imports this module, and
    // DriverInvitationsModule imports CarsModule. They are used for the
    // cascades of a car deletion and of a transfer.
    MongooseModule.forFeature([
      { name: CarOwnership.name, schema: CarOwnershipSchema },
      { name: CarTransferRequest.name, schema: CarTransferRequestSchema },
      { name: Car.name, schema: CarSchema },
      { name: DriverInvitation.name, schema: DriverInvitationSchema },
      { name: OwnerDrivers.name, schema: OwnerDriversSchema },
    ]),
  ],
  controllers: [CarOwnershipsController],
  providers: [
    CarOwnershipsService,
    CarOwnershipsRepository,
    CarTransferRequestsService,
    CarTransferRequestsRepository,
  ],
  exports: [CarOwnershipsService],
})
export class CarOwnershipsModule {}
