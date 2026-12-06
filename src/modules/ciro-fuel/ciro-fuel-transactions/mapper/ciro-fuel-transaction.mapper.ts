import { toIdString } from '../../mapper.utils';
import { CiroFuelTransactionResponseDto } from '../interface/ciro-fuel-transaction-response.dto';
import { CiroFuelTransaction } from '../schemas/ciro-fuel-transaction.schema';

export class CiroFuelTransactionMapper {
  static toResponseDto(
    entity: CiroFuelTransaction,
  ): CiroFuelTransactionResponseDto {
    return {
      id: entity._id,
      amountPaid: entity.amountPaid,
      amountRefueled: entity.amountRefueled,
      stationId: toIdString(entity.station),
      carId: toIdString(entity.car),
      driverId: toIdString(entity.driver),
      ownerId: toIdString(entity.owner),
      paymentVerificationId: toIdString(entity.paymentVerification),
      fuelType: entity.fuelType,
      status: entity.status,
      failureReason: entity.failureReason,
      paymentProcessingStartedAt: entity.paymentProcessingStartedAt,
      paymentAttempt: entity.paymentAttempt,
      transferSucceededAt: entity.transferSucceededAt,
      transferProviderReference: entity.transferProviderReference,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toResponseDtos(
    entities: CiroFuelTransaction[],
  ): CiroFuelTransactionResponseDto[] {
    return entities.map((entity) => this.toResponseDto(entity));
  }
}
