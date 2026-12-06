import { toIdString } from '../../mapper.utils';
import {
  CiroFuelTransactionAdminResponseDto,
  CiroFuelTransactionResponseDto,
} from '../interface/ciro-fuel-transaction-response.dto';
import { CiroFuelTransaction } from '../schemas/ciro-fuel-transaction.schema';

export class CiroFuelTransactionMapper {
  /** User-facing: leaves out the payment processing internals. */
  static toResponseDto(
    entity: CiroFuelTransaction,
  ): CiroFuelTransactionResponseDto {
    return {
      id: entity._id,
      amountPaid: entity.amountPaid,
      amountHalalas: entity.amountHalalas,
      amountRefueled: entity.amountRefueled,
      stationId: toIdString(entity.station),
      carId: toIdString(entity.car),
      driverId: toIdString(entity.driver),
      ownerId: toIdString(entity.owner),
      paymentVerificationId: toIdString(entity.paymentVerification),
      fuelType: entity.fuelType,
      status: entity.status,
      transferSucceededAt: entity.transferSucceededAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toAdminResponseDto(
    entity: CiroFuelTransaction,
  ): CiroFuelTransactionAdminResponseDto {
    return {
      ...CiroFuelTransactionMapper.toResponseDto(entity),
      paymentProcessingStartedAt: entity.paymentProcessingStartedAt,
      paymentAttempt: entity.paymentAttempt,
      transferProviderReference: entity.transferProviderReference,
      failureReason: entity.failureReason,
    };
  }

  static toResponseDtos(
    entities: CiroFuelTransaction[],
  ): CiroFuelTransactionResponseDto[] {
    return entities.map((entity) => this.toResponseDto(entity));
  }
}
