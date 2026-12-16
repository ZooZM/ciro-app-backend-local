import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { PaymentVerificationRejectionReason } from '../enum/payment-verification-rejection-reason.enum';
import { PaymentVerificationStatus } from '../enum/payment-verification-status.enum';

export interface DashboardReadingResponse {
  odometerKm?: number;
  distanceToEmptyKm?: number;
  dashboardQrValue?: string;
  dashboardQrMatchesCar?: boolean;
}

export interface FuelTransactionRefResponse {
  id: string;
  status: string;
  failureReason: string | null;
  amountPaid: number;
}

export interface ManualReviewResponseDto {
  requestedAt: Date;
  reason?: string;
  /** The owner must decide before this; absent until the driver submits. */
  expiresAt?: Date;
  decidedAt?: Date;
  approvedLiters?: number;
  note?: string;
}

export interface PaymentVerificationResponseDto {
  id: string;
  carId: string;
  driverId: string;
  stationId: string;
  status?: PaymentVerificationStatus;
  /** Image fields hold the authenticated image route, or are absent. */
  carDashboardImageBefore?: string;
  carDashboardImageAfter?: string;
  pumper_image?: string;
  fuelType?: FuelTypes;
  liters?: number;
  unitPrice?: number;
  totalAmount?: number;
  authoritativeUnitPrice?: number;
  calculatedTotalAmount?: number;
  currentTankLevelLiters?: number;
  rejectionReasons: PaymentVerificationRejectionReason[];
  carFuelTypeSnapshot?: FuelTypes;
  carTankCapacitySnapshot?: number;
  carOwnerIdSnapshot?: string;
  stationFuelTypesSnapshot?: FuelTypes[];
  completedAt?: Date;
  /** Present once the driver requested manual verification. */
  manualReview?: ManualReviewResponseDto;
  createdAt?: Date;
  updatedAt?: Date;
  readings: {
    before?: DashboardReadingResponse;
    after?: DashboardReadingResponse;
  };
  fuelTransaction?: FuelTransactionRefResponse;
  /** B-15, start response only. A yes/no; the balance is never returned. */
  ownerWalletCoversFullTank?: boolean;
}
