import { toIdString } from '../../mapper.utils';
import {
  DriverInvitationResponseDto,
  PopulatedDriverInvitationResponseDto,
} from '../interface/driver-invitation-response.dto';
import { DriverInvitation } from '../schemas/driver-invitation.schema';
import { CarMapper } from '../../cars/mapper/car.mapper';

export class DriverInvitationMapper {
  static toResponseDto(entity: DriverInvitation): DriverInvitationResponseDto {
    return {
      id: entity._id.toString(),
      ownerId: toIdString(entity.owner),
      driverId: toIdString(entity.driver),
      carId: toIdString(entity.car),
      status: entity.status,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toPopulatedResponseDto(
    entity: DriverInvitation,
  ): PopulatedDriverInvitationResponseDto {
    return {
      id: entity._id.toString(),
      ownerId: toIdString(entity.owner),
      driverId: toIdString(entity.driver),
      status: entity.status,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      car: CarMapper.toCarSummaryResponseDto(entity.car),
      owner: CarMapper.toPopulatedUserResponseDto(entity.owner),
      driver: CarMapper.toPopulatedUserResponseDto(entity.driver),
    };
  }
}
