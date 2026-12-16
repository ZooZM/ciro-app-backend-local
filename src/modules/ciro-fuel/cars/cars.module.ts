import { Module, OnModuleInit } from '@nestjs/common';
import { CarsService } from './cars.service';
import { CarsController } from './cars.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Car, CarSchema } from './schemas/car.schema';
import { UsersModule } from '../../users/users.module';
import { CarsRepository } from './cars.repository';
import { OwnerDriversModule } from '../owner-drivers/owner-drivers.module';
import {
  PaymentVerification,
  PaymentVerificationSchema,
} from '../payment-verifications/schemas/payment-verification.schema';
import { CarOwnershipsModule } from '../car-ownerships/car-ownerships.module';
import { CarModelImagesModule } from '../car-model-images/car-model-images.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Car.name, schema: CarSchema },
      { name: PaymentVerification.name, schema: PaymentVerificationSchema },
    ]),
    UsersModule,
    OwnerDriversModule,
    CarOwnershipsModule,
    CarModelImagesModule,
  ],
  controllers: [CarsController],
  providers: [CarsService, CarsRepository],
  exports: [CarsService],
})
export class CarsModule implements OnModuleInit {
  constructor(private readonly carsRepository: CarsRepository) {}

  async onModuleInit(): Promise<void> {
    await this.carsRepository.dropLegacyPlateIndex();
    await this.carsRepository.backfillPlateKeys();
  }
}
