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

export interface PaymentVerificationResponseDto {
  id: string;
  carId: string;
  driverId: string;
  stationId: string;
  status?: PaymentVerificationStatus;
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
