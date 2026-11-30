import { Types } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { DriverInvitation } from '../schemas/driver-invitation.schema';

export class DriverInvitationMapper {
  static toDto(entity: DriverInvitation) {
    return {
      id: entity._id.toString(),
      owner: entity.owner.toString(),
      driver: entity.driver.toString(),
      car:
        entity.car instanceof Types.ObjectId
          ? entity.car.toString()
          : (entity.car as Partial<Car>),
      status: entity.status,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
    };
  }

  static toDtosList(list: DriverInvitation[]) {
    return list.map((entity) => this.toDto(entity));
  }
}
