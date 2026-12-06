import { Module } from '@nestjs/common';
import { CarsService } from './cars.service';
import { CarsController } from './cars.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Car, CarSchema } from './schemas/car.schema';
import { UsersModule } from '../../users/users.module';
import { CarsRepository } from './cars.repository';
import { CarOwnershipsModule } from '../car-ownerships/car-ownerships.module';
import { CarModelImagesModule } from '../car-model-images/car-model-images.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Car.name, schema: CarSchema }]),
    UsersModule,
    CarOwnershipsModule,
    CarModelImagesModule,
  ],
  controllers: [CarsController],
  providers: [CarsService, CarsRepository],
  exports: [CarsService],
})
export class CarsModule {}
