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

@Module({
  imports: [
    UsersModule,
    // Car model is registered directly: CarsModule imports this module.
    MongooseModule.forFeature([
      { name: CarOwnership.name, schema: CarOwnershipSchema },
      { name: Car.name, schema: CarSchema },
    ]),
  ],
  controllers: [CarOwnershipsController],
  providers: [CarOwnershipsService, CarOwnershipsRepository],
  exports: [CarOwnershipsService],
})
export class CarOwnershipsModule {}
