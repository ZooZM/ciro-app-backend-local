import { Types } from 'mongoose';
import { PaymentVerification } from '../schemas/payment-verification.schema';

export class PaymentVerificationMapper {
  static toDto(entity: PaymentVerification) {
    return {
      id: entity._id.toString(),
      car:
        entity.car instanceof Types.ObjectId
          ? entity.car.toString()
          : entity.car,
      driver:
        entity.driver instanceof Types.ObjectId
          ? entity.driver.toString()
          : entity.driver,
      station:
        entity.station instanceof Types.ObjectId
          ? entity.station.toString()
          : entity.station,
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

  static toDtosList(list: PaymentVerification[]) {
    return list.map((entity) => this.toDto(entity));
  }
}
