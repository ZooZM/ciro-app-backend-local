import { toIdString } from '../../../mapper.utils';
import { CarTransferStatus } from '../enum/car-transfer-status.enum';
import { CarTransferRequestResponseDto } from '../interface/car-transfer-request-response.dto';
import { CarTransferRequest } from '../schemas/car-transfer-request.schema';

export class CarTransferRequestMapper {
  /** A PENDING request past `expiresAt` is shown as EXPIRED. */
  static toResponseDto(
    entity: CarTransferRequest,
    now: Date = new Date(),
  ): CarTransferRequestResponseDto {
    const overdue =
      entity.status === CarTransferStatus.PENDING && entity.expiresAt <= now;

    return {
      id: toIdString(entity._id),
      carId: toIdString(entity.car),
      fromOwnerId: toIdString(entity.fromOwner),
      toOwnerId: toIdString(entity.toOwner),
      keepDrivers: entity.keepDrivers,
      status: overdue ? CarTransferStatus.EXPIRED : entity.status,
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }
}
