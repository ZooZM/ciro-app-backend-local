import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { TransactionStatus } from '../enum/transaction-status.enum';
import { PaymentFailureReason } from '../enum/payment-failure-reason.enum';

/** What the owner and driver see. */
export interface CiroFuelTransactionResponseDto {
  id: string;
  amountPaid: number;
  amountHalalas: number;
  amountRefueled: number;
  stationId: string;
  carId: string;
  driverId: string;
  ownerId: string;
  paymentVerificationId: string;
  fuelType: FuelTypes;
  status: TransactionStatus;
  transferSucceededAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

/** Adds the payment processing internals, for admins. */
export interface CiroFuelTransactionAdminResponseDto extends CiroFuelTransactionResponseDto {
  paymentProcessingStartedAt?: Date;
  paymentAttempt: number;
  transferProviderReference?: string;
  failureReason?: PaymentFailureReason;
}
