import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../../users/users.module';
import { OwnerDriversController } from './owner-drivers.controller';
import { OwnerDriversRepository } from './owner-drivers.repository';
import { OwnerDriversService } from './owner-drivers.service';
import {
  OwnerDrivers,
  OwnerDriversSchema,
} from './schemas/owner-drivers.schema';
import { Car, CarSchema } from '../cars/schemas/car.schema';

@Module({
  imports: [
    UsersModule,
    // Car model registered directly to pull removed drivers off the owner's
    // cars; importing CarsModule is not needed for that.
    MongooseModule.forFeature([
      { name: OwnerDrivers.name, schema: OwnerDriversSchema },
      { name: Car.name, schema: CarSchema },
    ]),
  ],
  controllers: [OwnerDriversController],
  providers: [OwnerDriversService, OwnerDriversRepository],
  exports: [OwnerDriversService],
})
export class OwnerDriversModule {}
