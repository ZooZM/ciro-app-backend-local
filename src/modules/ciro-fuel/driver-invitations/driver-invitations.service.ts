import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationsRepository } from './driver-invitations.repository';
import {
  DriverInvitationDocument,
  DriverInvitationLean,
} from './schemas/driver-invitation.schema';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';
import { UsersService } from '../../users/users.service';
import { CarsService } from '../cars/cars.service';
import { OwnerDriversService } from '../owner-drivers/owner-drivers.service';
import { toIdString } from '../mapper.utils';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';

@Injectable()
export class DriverInvitationsService {
  constructor(
    private readonly driverInvitationsRepository: DriverInvitationsRepository,
    private readonly usersService: UsersService,
    private readonly carsService: CarsService,
    private readonly ownerDriversService: OwnerDriversService,
  ) {}

  async create(
    createDriverInvitationDto: CreateDriverInvitationDto,
  ): Promise<DriverInvitationDocument> {
    const existingOwner = await this.usersService.exists(
      createDriverInvitationDto.owner,
    );
    if (!existingOwner) {
      throw new NotFoundException('Owner not found');
    }

    const existingDriver = await this.usersService.exists(
      createDriverInvitationDto.driver,
    );
    if (!existingDriver) {
      throw new NotFoundException('Driver not found');
    }

    // B-08: only the car's owner invites, never themselves, never someone
    // who already drives the car.
    const car = await this.carsService.findById(createDriverInvitationDto.car);
    if (toIdString(car.owner) !== createDriverInvitationDto.owner) {
      throw new ForbiddenException('Only the car owner can invite drivers');
    }
    if (createDriverInvitationDto.driver === createDriverInvitationDto.owner) {
      throw new BadRequestException('The owner cannot be a driver');
    }
    if (
      (car.drivers ?? []).some(
        (d) => toIdString(d) === createDriverInvitationDto.driver,
      )
    ) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.INVITE_EXISTS,
        'This person already drives the car',
      );
    }
    const open = await this.driverInvitationsRepository.findOpen(
      createDriverInvitationDto.owner,
      createDriverInvitationDto.driver,
      createDriverInvitationDto.car,
    );
    if (open) {
      throw this.inviteExists();
    }

    try {
      return await this.driverInvitationsRepository.create(
        createDriverInvitationDto,
      );
    } catch (error) {
      // Lost a race with a concurrent invite (partial unique index).
      if (isDuplicateKeyError(error)) throw this.inviteExists();
      throw error;
    }
  }

  private inviteExists() {
    return fuelException(
      ConflictException,
      FuelErrorCode.INVITE_EXISTS,
      'An invitation to this person for this car is already open',
    );
  }

  /** B-06 */
  findReceived(userId: string): Promise<DriverInvitationLean[]> {
    return this.driverInvitationsRepository.findReceived(userId);
  }

  /** B-06 */
  findSent(userId: string): Promise<DriverInvitationLean[]> {
    return this.driverInvitationsRepository.findSent(userId);
  }

  findAll(): Promise<DriverInvitationDocument[]> {
    return this.driverInvitationsRepository.findAll();
  }

  async findOne(id: string): Promise<DriverInvitationDocument> {
    const invitation = await this.driverInvitationsRepository.findById(id);

    if (!invitation) {
      throw new NotFoundException('Driver invitation not found');
    }

    return invitation;
  }

  async remove(id: string): Promise<DriverInvitationDocument> {
    const invitation = await this.driverInvitationsRepository.delete(id);

    if (!invitation) {
      throw new NotFoundException('Driver invitation not found');
    }

    return invitation;
  }

  async acceptInvitation(id: string): Promise<void> {
    const invitation = await this.findPendingInvitation(id);

    const existingCar = await this.carsService.exists(
      toIdString(invitation.car),
    );
    if (!existingCar) {
      throw new NotFoundException('Car not found');
    }

    // Runs before the status update: if a later step fails the invitation
    // stays SENT, and a retry re-runs this safely ($addToSet is idempotent).
    await this.ownerDriversService.addDriver(
      toIdString(invitation.owner),
      toIdString(invitation.driver),
    );

    await this.driverInvitationsRepository.acceptInvitation(id);
  }

  async rejectInvitation(id: string): Promise<void> {
    await this.findPendingInvitation(id);

    await this.driverInvitationsRepository.rejectInvitation(id);
  }

  /** Only a SENT invitation can be accepted or rejected. */
  private async findPendingInvitation(
    id: string,
  ): Promise<DriverInvitationDocument> {
    const invitation = await this.driverInvitationsRepository.findById(id);

    if (!invitation) {
      throw new NotFoundException('Driver invitation not found');
    }

    if (invitation.status !== DriverInvitationStatus.SENT) {
      throw new ConflictException(
        `Driver invitation already ${invitation.status}`,
      );
    }

    return invitation;
  }
}
