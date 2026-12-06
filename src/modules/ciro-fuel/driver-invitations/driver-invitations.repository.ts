import {
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import {
  DriverInvitation,
  DriverInvitationDocument,
  DriverInvitationLean,
  LEGACY_INVITATION_INDEX,
} from './schemas/driver-invitation.schema';
import { Car, CarDocument } from '../cars/schemas/car.schema';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';

@Injectable()
export class DriverInvitationsRepository implements OnModuleInit {
  private readonly logger = new Logger(DriverInvitationsRepository.name);

  constructor(
    @InjectModel(DriverInvitation.name)
    private readonly driverInvitationsModel: Model<DriverInvitationDocument>,
    @InjectModel(Car.name)
    private readonly carsModel: Model<CarDocument>,
  ) {}

  /**
   * B-08: the old `{owner, driver, car}` unique index covers every status, so
   * it would block a re-invite after a rejection. Drop it; the partial one in
   * the schema replaces it.
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.driverInvitationsModel.collection.dropIndex(
        LEGACY_INVITATION_INDEX,
      );
      this.logger.log(`Dropped legacy index ${LEGACY_INVITATION_INDEX}`);
    } catch (error) {
      const code = (error as { code?: number }).code;
      // 27 IndexNotFound, 26 NamespaceNotFound: nothing to drop.
      if (code !== 27 && code !== 26) {
        this.logger.warn(`Could not drop legacy index: ${String(error)}`);
      }
    }
    try {
      await this.driverInvitationsModel.createIndexes();
    } catch (error) {
      this.logger.warn(`Could not create invitation indexes: ${String(error)}`);
    }
  }

  /** B-06: invitations sent to [driverId], with the owner and the car. */
  async findReceived(driverId: string): Promise<DriverInvitationLean[]> {
    return this.driverInvitationsModel
      .find({ driver: new Types.ObjectId(driverId) })
      .sort({ createdAt: -1 })
      .populate('owner', 'name avatarUrl username')
      .populate('car')
      .lean()
      .exec();
  }

  /** B-06: invitations [ownerId] sent, with the driver and the car. */
  async findSent(ownerId: string): Promise<DriverInvitationLean[]> {
    return this.driverInvitationsModel
      .find({ owner: new Types.ObjectId(ownerId) })
      .sort({ createdAt: -1 })
      .populate('driver', 'name avatarUrl username')
      .populate('car')
      .lean()
      .exec();
  }

  /** The open (`sent`) invitation for this trio, if any. */
  async findOpen(
    owner: string,
    driver: string,
    car: string,
  ): Promise<{ _id: Types.ObjectId } | null> {
    return this.driverInvitationsModel.exists({
      owner: new Types.ObjectId(owner),
      driver: new Types.ObjectId(driver),
      car: new Types.ObjectId(car),
      status: DriverInvitationStatus.SENT,
    });
  }

  async create(
    createDriverInvitationDto: CreateDriverInvitationDto,
  ): Promise<DriverInvitationDocument> {
    const { owner, driver, car, ...invitation } = createDriverInvitationDto;

    return this.driverInvitationsModel.create({
      ...invitation,
      owner: new Types.ObjectId(owner),
      driver: new Types.ObjectId(driver),
      car: new Types.ObjectId(car),
    });
  }

  async findAll(): Promise<DriverInvitationDocument[]> {
    return this.driverInvitationsModel.find();
  }

  async findById(id: string): Promise<DriverInvitationDocument | null> {
    return this.driverInvitationsModel.findById(id);
  }

  async delete(id: string): Promise<DriverInvitationDocument | null> {
    return this.driverInvitationsModel.findByIdAndDelete(id);
  }

  async acceptInvitation(id: string): Promise<void> {
    const invitation = await this.driverInvitationsModel.findById(id);

    if (!invitation) {
      throw new NotFoundException('Driver invitation not found');
    }

    // $addToSet makes retries safe if the following status update fails.
    const car = await this.carsModel.findByIdAndUpdate(
      invitation.car,
      { $addToSet: { drivers: invitation.driver } },
      { returnDocument: 'after' },
    );

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    const acceptedInvitation =
      await this.driverInvitationsModel.findByIdAndUpdate(
        id,
        { status: DriverInvitationStatus.ACCEPTED },
        { returnDocument: 'after' },
      );

    if (!acceptedInvitation) {
      throw new NotFoundException('Driver invitation not found');
    }
  }

  async rejectInvitation(id: string): Promise<void> {
    await this.driverInvitationsModel.findByIdAndUpdate(id, {
      status: DriverInvitationStatus.REJECTED,
    });
  }

  async exists(id: string): Promise<{ _id: Types.ObjectId } | null> {
    return this.driverInvitationsModel.exists({ _id: id });
  }
}
