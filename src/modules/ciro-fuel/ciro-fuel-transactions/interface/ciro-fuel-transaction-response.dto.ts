import {
  CarSummaryResponseDto,
  PopulatedUserResponseDto,
} from '../../cars/interface/car-response.dto';
import { DashboardReadingResponse } from '../../payment-verifications/interface/payment-verification-response.dto';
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

/** B-16: `GET /ciro-fuel-transactions/:id`. */
export interface CiroFuelTransactionDetailResponseDto extends CiroFuelTransactionResponseDto {
  car: CarSummaryResponseDto;
  driver: PopulatedUserResponseDto;
  station: { id: string; name?: string; address?: string };
  /** The published price per liter the amount was calculated with. */
  unitPrice?: number;
  readings: {
    before?: DashboardReadingResponse;
    after?: DashboardReadingResponse;
  };
  /** Which evidence photos exist; the images are read by id and type. */
  evidence: {
    dashboardBefore: boolean;
    pump: boolean;
    dashboardAfter: boolean;
  };
}

/** Adds the payment processing internals, for admins. */
export interface CiroFuelTransactionAdminResponseDto extends CiroFuelTransactionResponseDto {
  paymentProcessingStartedAt?: Date;
  paymentAttempt: number;
  transferProviderReference?: string;
  failureReason?: PaymentFailureReason;
}
