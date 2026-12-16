import { toIdString } from '../../mapper.utils';
import { ImageKind } from '../consts/payment-verification.constants';
import {
  DashboardReadingResponse,
  FuelTransactionRefResponse,
  ManualReviewResponseDto,
  PaymentVerificationResponseDto,
} from '../interface/payment-verification-response.dto';
import {
  ManualReview,
  PaymentVerification,
} from '../schemas/payment-verification.schema';

/** `decidedBy` is left out: it is always the car owner snapshot. */
function manualReviewDto(
  review: ManualReview | undefined,
): ManualReviewResponseDto | undefined {
  if (!review) return undefined;
  return {
    requestedAt: review.requestedAt,
    reason: review.reason,
    expiresAt: review.expiresAt,
    decidedAt: review.decidedAt,
    approvedLiters: review.approvedLiters,
    note: review.note,
  };
}

/** The authenticated image route; the stored file name is never exposed. */
function imageUrl(
  id: string,
  kind: ImageKind,
  stored: string | undefined,
): string | undefined {
  return stored ? `/payment-verification/${id}/images/${kind}` : undefined;
}

export class PaymentVerificationMapper {
  /** `ocrRaw` is stored for audit and never returned. */
  static readings(entity: PaymentVerification): {
    before?: DashboardReadingResponse;
    after?: DashboardReadingResponse;
  } {
    const before: DashboardReadingResponse = {};
    if (entity.odometerBeforeKm !== undefined)
      before.odometerKm = entity.odometerBeforeKm;
    if (entity.distanceToEmptyBeforeKm !== undefined)
      before.distanceToEmptyKm = entity.distanceToEmptyBeforeKm;
    if (entity.dashboardQrValue !== undefined)
      before.dashboardQrValue = entity.dashboardQrValue;
    if (entity.dashboardQrMatchesCar !== undefined)
      before.dashboardQrMatchesCar = entity.dashboardQrMatchesCar;
    const after: DashboardReadingResponse = {};
    if (entity.odometerAfterKm !== undefined)
      after.odometerKm = entity.odometerAfterKm;
    if (entity.distanceToEmptyAfterKm !== undefined)
      after.distanceToEmptyKm = entity.distanceToEmptyAfterKm;
    return {
      ...(Object.keys(before).length ? { before } : {}),
      ...(Object.keys(after).length ? { after } : {}),
    };
  }

  static toResponseDto(
    entity: PaymentVerification,
    fuelTransaction?: FuelTransactionRefResponse,
  ): PaymentVerificationResponseDto {
    const id = toIdString(entity._id);
    return {
      id,
      carId: toIdString(entity.car),
      driverId: toIdString(entity.driver),
      stationId: toIdString(entity.station),
      status: entity.status,
      carDashboardImageBefore: imageUrl(
        id,
        'dashboard-before',
        entity.carDashboardImageBefore,
      ),
      carDashboardImageAfter: imageUrl(
        id,
        'dashboard-after',
        entity.carDashboardImageAfter,
      ),
      pumper_image: imageUrl(id, 'pump', entity.pumper_image),
      fuelType: entity.fuelType,
      liters: entity.liters,
      unitPrice: entity.unitPrice,
      totalAmount: entity.totalAmount,
      authoritativeUnitPrice: entity.authoritativeUnitPrice,
      calculatedTotalAmount: entity.calculatedTotalAmount,
      currentTankLevelLiters: entity.currentTankLevelLiters,
      rejectionReasons: entity.rejectionReasons,
      carFuelTypeSnapshot: entity.carFuelTypeSnapshot,
      carTankCapacitySnapshot: entity.carTankCapacitySnapshot,
      carOwnerIdSnapshot: entity.carOwnerIdSnapshot,
      stationFuelTypesSnapshot: entity.stationFuelTypesSnapshot,
      completedAt: entity.completedAt,
      manualReview: manualReviewDto(entity.manualReview),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      readings: PaymentVerificationMapper.readings(entity),
      ...(fuelTransaction ? { fuelTransaction } : {}),
    };
  }
}
