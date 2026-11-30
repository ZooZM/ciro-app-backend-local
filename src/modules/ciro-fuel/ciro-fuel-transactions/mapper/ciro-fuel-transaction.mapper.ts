import { Types } from 'mongoose';
import { CiroFuelTransaction } from '../schemas/ciro-fuel-transaction.schema';

export class CiroFuelTransactionMapper {
  static toDto(entity: CiroFuelTransaction) {
    return {
      id: entity._id.toString(),
      amountPaid: entity.amountPaid,
      amountRefueled: entity.amountRefueled,
      station:
        entity.station instanceof Types.ObjectId
          ? entity.station.toString()
          : entity.station,
      car:
        entity.car instanceof Types.ObjectId
          ? entity.car.toString()
          : entity.car,
      driver:
        entity.driver instanceof Types.ObjectId
          ? entity.driver.toString()
          : entity.driver,
      owner:
        entity.owner instanceof Types.ObjectId
          ? entity.owner.toString()
          : entity.owner,
      paymentVerification:
        entity.paymentVerification instanceof Types.ObjectId
          ? entity.paymentVerification.toString()
          : entity.paymentVerification,
      fuelType: entity.fuelType,
      status: entity.status,
      paymentProcessingStartedAt: entity.paymentProcessingStartedAt,
      transferSucceededAt: entity.transferSucceededAt,
      transferProviderReference: entity.transferProviderReference,
    };
  }

  static toDtosList(list: CiroFuelTransaction[]) {
    return list.map((entity) => this.toDto(entity));
  }
}
