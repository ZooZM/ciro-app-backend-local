import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { MongooseModule } from '@nestjs/mongoose';
import { TransactionsModule } from '../../transactions/transactions.module';
import { WalletModule } from '../../wallet/wallet.module';
import { UsersModule } from '../../users/users.module';
import { CiroFuelPaymentService } from './ciro-fuel-payment.service';
import { CiroFuelPaymentController } from './ciro-fuel-payment.controller';
import {
  CiroFuelPayment,
  CiroFuelPaymentSchema,
} from './schemas/ciro-fuel-payment.schema';
import { CiroFuelPaymentRepository } from './ciro-fuel-payment.repository';

@Module({
  imports: [
    HttpModule,
    MongooseModule.forFeature([
      { name: CiroFuelPayment.name, schema: CiroFuelPaymentSchema },
    ]),
    TransactionsModule,
    WalletModule,
    UsersModule,
  ],
  controllers: [CiroFuelPaymentController],
  providers: [CiroFuelPaymentService, CiroFuelPaymentRepository],
  exports: [CiroFuelPaymentService],
})
export class CiroFuelPaymentModule {}
