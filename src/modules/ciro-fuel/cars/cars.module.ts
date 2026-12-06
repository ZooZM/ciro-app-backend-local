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

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Car.name, schema: CarSchema },
      { name: PaymentVerification.name, schema: PaymentVerificationSchema },
    ]),
    UsersModule,
    OwnerDriversModule,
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
