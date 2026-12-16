import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DriverInvitationsService } from './driver-invitations.service';
import { DriverInvitationsController } from './driver-invitations.controller';
import {
  DriverInvitation,
  DriverInvitationSchema,
} from './schemas/driver-invitation.schema';
import {
  DriverInvitationBatch,
  DriverInvitationBatchSchema,
} from './schemas/driver-invitation-batch.schema';
import { DriverInvitationsRepository } from './driver-invitations.repository';
import { CarsModule } from '../cars/cars.module';
import { UsersModule } from '../../users/users.module';
import { Car, CarSchema } from '../cars/schemas/car.schema';
import {
  OwnerDrivers,
  OwnerDriversSchema,
} from '../owner-drivers/schemas/owner-drivers.schema';

@Module({
  imports: [
    UsersModule,
    CarsModule,
    // Car and OwnerDrivers models are registered directly: accepting writes
    // both inside the invitation's transaction.
    MongooseModule.forFeature([
      { name: DriverInvitation.name, schema: DriverInvitationSchema },
      { name: DriverInvitationBatch.name, schema: DriverInvitationBatchSchema },
      { name: Car.name, schema: CarSchema },
      { name: OwnerDrivers.name, schema: OwnerDriversSchema },
    ]),
  ],
  controllers: [DriverInvitationsController],
  providers: [DriverInvitationsService, DriverInvitationsRepository],
})
export class DriverInvitationsModule {}
