import { toIdString } from '../../mapper.utils';
import {
  DashboardReadingResponse,
  FuelTransactionRefResponse,
  PaymentVerificationResponseDto,
} from '../interface/payment-verification-response.dto';
import { PaymentVerification } from '../schemas/payment-verification.schema';

export class PaymentVerificationMapper {
  /** `ocrRaw` is stored for audit and never returned. */
  private static readings(entity: PaymentVerification): {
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
    return {
      id: entity._id.toString(),
      carId: toIdString(entity.car),
      driverId: toIdString(entity.driver),
      stationId: toIdString(entity.station),
      status: entity.status,
      carDashboardImageBefore: entity.carDashboardImageBefore,
      carDashboardImageAfter: entity.carDashboardImageAfter,
      pumper_image: entity.pumper_image,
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
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      readings: PaymentVerificationMapper.readings(entity),
      ...(fuelTransaction ? { fuelTransaction } : {}),
    };
  }
}
