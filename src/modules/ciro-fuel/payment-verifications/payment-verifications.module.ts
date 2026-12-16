import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { PaymentVerificationsService } from './payment-verifications.service';
import { PaymentVerificationsController } from './payment-verifications.controller';
import {
  PaymentVerification,
  PaymentVerificationSchema,
} from './schemas/payment-verification.schema';
import { PaymentVerificationsRepository } from './payment-verifications.repository';
import { PaymentVerificationStageGuard } from './guards/payment-verification-stage.guard';
import { PaymentVerificationsMaintenanceProcessor } from './payment-verifications-maintenance.processor';
import { PV_MAINTENANCE_QUEUE } from './consts/payment-verification.constants';
import { CarsModule } from '../cars/cars.module';
import { FuelPricesModule } from '../fuel-prices/fuel-prices.module';
import { StationsModule } from '../stations/stations.module';
import { WalletModule } from '../../wallet/wallet.module';
import { CiroFuelTransactionsModule } from '../ciro-fuel-transactions/ciro-fuel-transactions.module';
import { NotificationsModule } from '../../notifications/notifications.module';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: PaymentVerification.name, schema: PaymentVerificationSchema },
    ]),
    BullModule.registerQueue({ name: PV_MAINTENANCE_QUEUE }),
    CarsModule,
    StationsModule,
    FuelPricesModule,
    CiroFuelTransactionsModule,
    WalletModule,
    // Manual verification pushes (PushService.sendToUser).
    NotificationsModule,
  ],
  controllers: [PaymentVerificationsController],
  providers: [
    PaymentVerificationsService,
    PaymentVerificationsRepository,
    PaymentVerificationStageGuard,
    PaymentVerificationsMaintenanceProcessor,
  ],
})
export class PaymentVerificationsModule {}
