import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationsRepository } from './driver-invitations.repository';
import { DriverInvitationDocument } from './schemas/driver-invitation.schema';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';
import { UsersService } from '../../users/users.service';
import { CarsService } from '../cars/cars.service';
import { OwnerDriversService } from '../owner-drivers/owner-drivers.service';
import { toIdString } from '../mapper.utils';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';

export const INVITATION_NOT_FOUND = 'Driver invitation not found';

@Injectable()
export class DriverInvitationsService {
  constructor(
    private readonly driverInvitationsRepository: DriverInvitationsRepository,
    private readonly usersService: UsersService,
    private readonly carsService: CarsService,
    private readonly ownerDriversService: OwnerDriversService,
  ) {}

  async create(
    ownerId: string,
    createDriverInvitationDto: CreateDriverInvitationDto,
  ): Promise<DriverInvitationDocument> {
    const driverId = createDriverInvitationDto.driver.toLowerCase();

    if (driverId === ownerId) {
      throw new BadRequestException('Owner cannot invite themselves');
    }

    const existingDriver = await this.usersService.exists(driverId);
    if (!existingDriver) {
      throw new NotFoundException('Driver not found');
    }

    const car = await this.carsService.findById(createDriverInvitationDto.car);

    if (toIdString(car.owner) !== ownerId) {
      throw new ForbiddenException('Only the main owner can invite drivers');
    }

    if ((car.drivers ?? []).some((driver) => toIdString(driver) === driverId)) {
      throw new ConflictException('Driver is already assigned to this car');
    }

    try {
      return await this.driverInvitationsRepository.create(ownerId, {
        driver: driverId,
        car: createDriverInvitationDto.car,
      });
    } catch (error) {
      // Partial unique index: one SENT invitation per (owner, driver, car).
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('A pending invitation already exists');
      }
      throw error;
    }
  }

  findAllByOwnerId(ownerId: string): Promise<DriverInvitationDocument[]> {
    return this.driverInvitationsRepository.findAllByOwnerId(ownerId);
  }

  findAllByDriverId(driverId: string): Promise<DriverInvitationDocument[]> {
    return this.driverInvitationsRepository.findAllByDriverId(driverId);
  }

  /** Only the inviting owner or the invited driver; anyone else gets 404. */
  async findOneFor(
    id: string,
    userId: string,
  ): Promise<DriverInvitationDocument> {
    const invitation = await this.findOne(id);

    if (
      toIdString(invitation.owner) !== userId &&
      toIdString(invitation.driver) !== userId
    ) {
      throw new NotFoundException(INVITATION_NOT_FOUND);
    }

    return invitation;
  }

  async acceptInvitation(id: string, driverId: string): Promise<void> {
    const invitation = await this.findPendingInvitation(id, 'driver', driverId);
    const ownerId = toIdString(invitation.owner);

    const car = await this.carsService.findById(toIdString(invitation.car));

    // The car was transferred after the invitation was sent.
    if (toIdString(car.owner) !== ownerId) {
      throw new ConflictException('Car has a new owner, invitation is stale');
    }

    // Runs before the status update: if a later step fails the invitation
    // stays SENT, and a retry re-runs this safely ($addToSet is idempotent).
    await this.ownerDriversService.addDriver(ownerId, driverId);

    await this.driverInvitationsRepository.acceptInvitation(id);
  }

  async rejectInvitation(id: string, driverId: string): Promise<void> {
    await this.findPendingInvitation(id, 'driver', driverId);

    await this.driverInvitationsRepository.rejectInvitation(id);
  }

  /** The inviting owner withdraws an invitation that is still SENT. */
  async cancelInvitation(
    id: string,
    ownerId: string,
  ): Promise<DriverInvitationDocument> {
    await this.findPendingInvitation(id, 'owner', ownerId);

    return this.remove(id);
  }

  // ----------------admin----------------

  findAll(): Promise<DriverInvitationDocument[]> {
    return this.driverInvitationsRepository.findAll();
  }

  async findOne(id: string): Promise<DriverInvitationDocument> {
    const invitation = await this.driverInvitationsRepository.findById(id);

    if (!invitation) {
      throw new NotFoundException(INVITATION_NOT_FOUND);
    }

    return invitation;
  }

  async remove(id: string): Promise<DriverInvitationDocument> {
    const invitation = await this.driverInvitationsRepository.delete(id);

    if (!invitation) {
      throw new NotFoundException(INVITATION_NOT_FOUND);
    }

    return invitation;
  }

  /**
   * Only a SENT invitation can be accepted, rejected or cancelled, and only by
   * the given party. Anyone else gets 404, so ids are not probeable.
   */
  private async findPendingInvitation(
    id: string,
    party: 'owner' | 'driver',
    userId: string,
  ): Promise<DriverInvitationDocument> {
    const invitation = await this.driverInvitationsRepository.findById(id);

    if (!invitation || toIdString(invitation[party]) !== userId) {
      throw new NotFoundException(INVITATION_NOT_FOUND);
    }

    if (invitation.status !== DriverInvitationStatus.SENT) {
      throw new ConflictException(
        `Driver invitation already ${invitation.status}`,
      );
    }

    return invitation;
  }
}
