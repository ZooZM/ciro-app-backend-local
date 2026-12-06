import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { BullModule } from '@nestjs/bullmq';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionsController } from './ciro-fuel-transactions.controller';
import {
  CiroFuelTransaction,
  CiroFuelTransactionSchema,
} from './schemas/ciro-fuel-transaction.schema';
import { CiroFuelTransactionsRepository } from './ciro-fuel-transactions.repository';
import { TransactionsModule } from '../../transactions/transactions.module';
import { WalletModule } from '../../wallet/wallet.module';
import { CIRO_FUEL_PAYMENT_QUEUE } from './ciro-fuel-payment.constants';
import { CiroFuelPaymentsService } from './ciro-fuel-payments.service';
import { CiroFuelPaymentWalletService } from './ciro-fuel-payment-wallet.service';
import { CiroFuelPaymentsProcessor } from './ciro-fuel-payments.processor';
import { CIRO_FUEL_TRANSFER_PROVIDER } from './payment-transfer.provider';
import { MockCardTransferProvider } from './mock-card-transfer.provider';
import { FuelNotificationsService } from './fuel-notifications.service';
import { NotificationsModule } from '../../notifications/notifications.module';
import { UsersModule } from '../../users/users.module';
import { CarsModule } from '../cars/cars.module';

@Module({
  imports: [
    TransactionsModule,
    WalletModule,
    NotificationsModule,
    UsersModule,
    CarsModule,
    BullModule.registerQueue({ name: CIRO_FUEL_PAYMENT_QUEUE }),
    MongooseModule.forFeature([
      {
        name: CiroFuelTransaction.name,
        schema: CiroFuelTransactionSchema,
      },
    ]),
  ],
  controllers: [CiroFuelTransactionsController],
  providers: [
    CiroFuelTransactionsService,
    CiroFuelTransactionsRepository,
    CiroFuelPaymentWalletService,
    CiroFuelPaymentsService,
    CiroFuelPaymentsProcessor,
    FuelNotificationsService,
    {
      provide: CIRO_FUEL_TRANSFER_PROVIDER,
      useClass: MockCardTransferProvider,
    },
  ],
  exports: [CiroFuelTransactionsService, FuelNotificationsService],
})
export class CiroFuelTransactionsModule {}
