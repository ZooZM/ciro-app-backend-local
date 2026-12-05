import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { TransactionStatus } from '../enum/transaction-status.enum';

export interface CiroFuelTransactionResponseDto {
  id: string;
  amountPaid: number;
  amountRefueled: number;
  stationId: string;
  carId: string;
  driverId: string;
  ownerId: string;
  paymentVerificationId: string;
  fuelType: FuelTypes;
  status: TransactionStatus;
  paymentProcessingStartedAt?: Date;
  paymentAttempt: number;
  transferSucceededAt?: Date;
  transferProviderReference?: string;
  createdAt: Date;
  updatedAt: Date;
}
