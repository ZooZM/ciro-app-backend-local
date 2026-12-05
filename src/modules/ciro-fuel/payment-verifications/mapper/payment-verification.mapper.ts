import { toIdString } from '../../mapper.utils';
import { PaymentVerificationResponseDto } from '../interface/payment-verification-response.dto';
import { PaymentVerification } from '../schemas/payment-verification.schema';

export class PaymentVerificationMapper {
  static toResponseDto(
    entity: PaymentVerification,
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
    };
  }
}
