import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { CreateDriverInvitationBatchDto } from './dto/create-driver-invitation-batch.dto';
import {
  DriverInvitationsRepository,
  InvitationParty,
} from './driver-invitations.repository';
import {
  DriverInvitation,
  DriverInvitationLean,
} from './schemas/driver-invitation.schema';
import { DriverInvitationBatch } from './schemas/driver-invitation-batch.schema';
import { ListDriverInvitationsQuery } from './dto/list-driver-invitations.query';
import { Page } from '../common/pagination';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';
import { UsersService } from '../../users/users.service';
import { CarsService } from '../cars/cars.service';
import { normalizeId, toIdString } from '../mapper.utils';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';
import {
  ACCEPT_CONFLICT_RETRY,
  CANNOT_INVITE_SELF,
  DRIVER_ALREADY_ON_CAR,
  DRIVER_NOT_FOUND,
  DRIVERS_ALREADY_ON_CAR,
  DRIVERS_NOT_FOUND,
  DUPLICATE_DRIVERS,
  INVITATION_ALREADY_PENDING,
  INVITATION_EXPIRED,
  INVITATION_NOT_FOUND,
  INVITATIONS_ALREADY_PENDING,
  MAX_ACCEPTED_TOO_HIGH,
  ONLY_MAIN_OWNER_CAN_INVITE,
  STALE_INVITATION,
} from './consts/driver-invitation.constants';

export { INVITATION_NOT_FOUND } from './consts/driver-invitation.constants';

export interface InvitationBatchResult {
  /** Null when no `maxAccepted` limit was given. */
  batch: DriverInvitationBatch | null;
  invitations: DriverInvitation[];
}

/** Why an accept was rolled back; handled after the transaction. */
class AcceptAborted extends Error {
  constructor(readonly reason: 'stale' | 'batch-full') {
    super(reason);
  }
}

/** 409 whose body lists the driver ids at fault in `data.driverIds`. */
function driversConflict(message: string, driverIds: string[]) {
  return fuelException(
    ConflictException,
    FuelErrorCode.INVITE_EXISTS,
    message,
    {
      data: { driverIds },
    },
  );
}

@Injectable()
export class DriverInvitationsService {
  constructor(
    private readonly driverInvitationsRepository: DriverInvitationsRepository,
    private readonly usersService: UsersService,
    private readonly carsService: CarsService,
  ) {}

  /** Invites one driver, with no limit. */
  async create(
    ownerId: string,
    createDriverInvitationDto: CreateDriverInvitationDto,
  ): Promise<DriverInvitation> {
    const { invitations } = await this.invite(
      ownerId,
      createDriverInvitationDto.car,
      [createDriverInvitationDto.driver],
    );
    return invitations[0];
  }

  /** B-06: invitations sent to the user, with the owner and the car. */
  findReceived(userId: string): Promise<DriverInvitationLean[]> {
    return this.driverInvitationsRepository.findReceived(userId);
  }

  /** B-06: invitations the user sent, with the driver and the car. */
  findSent(userId: string): Promise<DriverInvitationLean[]> {
    return this.driverInvitationsRepository.findSent(userId);
  }

  /**
   * Invites several drivers to one car, all or none. With `maxAccepted`, the
   * invitations share a batch: once `maxAccepted` of them are accepted, the
   * rest expire.
   */
  createBatch(
    ownerId: string,
    dto: CreateDriverInvitationBatchDto,
  ): Promise<InvitationBatchResult> {
    return this.invite(ownerId, dto.car, dto.drivers, dto.maxAccepted);
  }

  /** Invitations the owner sent, newest first. */
  findSentPage(
    ownerId: string,
    query: ListDriverInvitationsQuery,
  ): Promise<Page<DriverInvitationLean>> {
    return this.driverInvitationsRepository.findPage(
      { owner: ownerId, status: query.status },
      query,
    );
  }

  /** Invitations the driver received, newest first. */
  findReceivedPage(
    driverId: string,
    query: ListDriverInvitationsQuery,
  ): Promise<Page<DriverInvitationLean>> {
    return this.driverInvitationsRepository.findPage(
      { driver: driverId, status: query.status },
      query,
    );
  }

  /** Only the inviting owner or the invited driver; anyone else gets 404. */
  async findOneFor(id: string, userId: string): Promise<DriverInvitationLean> {
    const invitation = await this.findOne(id);

    if (
      toIdString(invitation.owner) !== userId &&
      toIdString(invitation.driver) !== userId
    ) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        INVITATION_NOT_FOUND,
      );
    }

    return invitation;
  }

  /**
   * The driver accepts. In one transaction: the invitation becomes ACCEPTED,
   * a batch slot is taken (the last slot expires the batch's other SENT
   * invitations), the driver joins the car, only while the inviting owner
   * still owns it, and the owner's driver list.
   */
  async acceptInvitation(
    id: string,
    driverId: string,
  ): Promise<DriverInvitationLean> {
    let accepted: DriverInvitationLean | null;

    try {
      accepted = await this.driverInvitationsRepository.runInTransaction(
        async (session) => {
          const invitation = await this.driverInvitationsRepository.transition(
            id,
            'driver',
            driverId,
            DriverInvitationStatus.ACCEPTED,
            session,
          );

          // Nothing written yet, so returning commits an empty transaction.
          if (!invitation) return null;

          if (invitation.batch) {
            const batch = await this.driverInvitationsRepository.takeBatchSlot(
              invitation.batch,
              session,
            );

            if (!batch) throw new AcceptAborted('batch-full');

            if (batch.acceptedCount >= batch.maxAccepted) {
              await this.driverInvitationsRepository.expirePendingInBatch(
                invitation.batch,
                session,
              );
            }
          }

          const added = await this.driverInvitationsRepository.addDriverToCar(
            new Types.ObjectId(toIdString(invitation.car)),
            invitation.owner,
            invitation.driver,
            session,
          );

          if (!added) throw new AcceptAborted('stale');

          await this.driverInvitationsRepository.addOwnerDriver(
            invitation.owner,
            invitation.driver,
            session,
          );

          return invitation;
        },
      );
    } catch (error) {
      if (error instanceof AcceptAborted) {
        // The transaction rolled back; the invitation can never succeed.
        await this.driverInvitationsRepository.markExpired(id);
        throw error.reason === 'stale'
          ? fuelException(
              ConflictException,
              FuelErrorCode.CONFLICT,
              STALE_INVITATION,
            )
          : fuelException(
              GoneException,
              FuelErrorCode.INVITE_EXPIRED,
              INVITATION_EXPIRED,
            );
      }
      // A concurrent first insert of the owner's driver list.
      if (isDuplicateKeyError(error)) {
        throw fuelException(
          ConflictException,
          FuelErrorCode.CONFLICT,
          ACCEPT_CONFLICT_RETRY,
        );
      }
      throw error;
    }

    if (!accepted) {
      return this.throwNotTransitioned(id, 'driver', driverId);
    }

    return accepted;
  }

  async rejectInvitation(
    id: string,
    driverId: string,
  ): Promise<DriverInvitationLean> {
    const rejected = await this.driverInvitationsRepository.transition(
      id,
      'driver',
      driverId,
      DriverInvitationStatus.REJECTED,
    );

    if (!rejected) {
      return this.throwNotTransitioned(id, 'driver', driverId);
    }

    return rejected;
  }

  /** The inviting owner withdraws an invitation that is still SENT. */
  async cancelInvitation(
    id: string,
    ownerId: string,
  ): Promise<DriverInvitationLean> {
    const deleted = await this.driverInvitationsRepository.deletePending(
      id,
      ownerId,
    );

    if (!deleted) {
      return this.throwNotTransitioned(id, 'owner', ownerId);
    }

    return deleted;
  }

  // ----------------admin----------------

  findPage(
    query: ListDriverInvitationsQuery,
  ): Promise<Page<DriverInvitationLean>> {
    return this.driverInvitationsRepository.findPage(
      { status: query.status },
      query,
    );
  }

  async findOne(id: string): Promise<DriverInvitationLean> {
    const invitation = await this.driverInvitationsRepository.findById(id);

    if (!invitation) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        INVITATION_NOT_FOUND,
      );
    }

    return invitation;
  }

  async remove(id: string): Promise<DriverInvitationLean> {
    const invitation = await this.driverInvitationsRepository.delete(id);

    if (!invitation) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        INVITATION_NOT_FOUND,
      );
    }

    return invitation;
  }

  /** Shared by single and batch invites. */
  private async invite(
    ownerId: string,
    carId: string,
    drivers: string[],
    maxAccepted?: number,
  ): Promise<InvitationBatchResult> {
    const owner = normalizeId(ownerId);
    const driverIds = drivers.map(normalizeId);
    const single = driverIds.length === 1;

    if (new Set(driverIds).size !== driverIds.length) {
      throw fuelException(
        BadRequestException,
        FuelErrorCode.INVITE_INVALID,
        DUPLICATE_DRIVERS,
      );
    }
    if (driverIds.includes(owner)) {
      throw fuelException(
        BadRequestException,
        FuelErrorCode.INVITE_INVALID,
        CANNOT_INVITE_SELF,
      );
    }
    if (maxAccepted !== undefined && maxAccepted > driverIds.length) {
      throw fuelException(
        BadRequestException,
        FuelErrorCode.INVITE_INVALID,
        MAX_ACCEPTED_TOO_HIGH,
      );
    }

    await this.assertDriversExist(driverIds);

    const car = await this.carsService.findById(carId);

    if (toIdString(car.owner) !== owner) {
      throw fuelException(
        ForbiddenException,
        FuelErrorCode.NOT_CAR_OWNER,
        ONLY_MAIN_OWNER_CAN_INVITE,
      );
    }

    const onCar = new Set((car.drivers ?? []).map(toIdString));
    const alreadyOnCar = driverIds.filter((driverId) => onCar.has(driverId));
    if (alreadyOnCar.length > 0) {
      throw driversConflict(
        single ? DRIVER_ALREADY_ON_CAR : DRIVERS_ALREADY_ON_CAR,
        alreadyOnCar,
      );
    }

    const pending = await this.driverInvitationsRepository.findPendingDriverIds(
      owner,
      carId,
      driverIds,
    );
    if (pending.length > 0) {
      throw driversConflict(
        single ? INVITATION_ALREADY_PENDING : INVITATIONS_ALREADY_PENDING,
        pending.map(toIdString),
      );
    }

    try {
      return await this.driverInvitationsRepository.runInTransaction(
        async (session) => {
          const batch =
            maxAccepted === undefined
              ? null
              : await this.driverInvitationsRepository.createBatch(
                  owner,
                  carId,
                  maxAccepted,
                  session,
                );
          const invitations = await this.driverInvitationsRepository.createMany(
            owner,
            carId,
            driverIds,
            batch?._id,
            session,
          );
          return { batch, invitations };
        },
      );
    } catch (error) {
      // Lost a race with a concurrent invite: one-pending-invitation index.
      if (isDuplicateKeyError(error)) {
        throw fuelException(
          ConflictException,
          FuelErrorCode.INVITE_EXISTS,
          single ? INVITATION_ALREADY_PENDING : INVITATIONS_ALREADY_PENDING,
        );
      }
      throw error;
    }
  }

  private async assertDriversExist(driverIds: string[]): Promise<void> {
    const results = await Promise.all(
      driverIds.map((driverId) => this.usersService.exists(driverId)),
    );
    const missing = driverIds.filter((_, index) => !results[index]);

    if (missing.length > 0) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        driverIds.length === 1 ? DRIVER_NOT_FOUND : DRIVERS_NOT_FOUND,
        { data: { driverIds: missing } },
      );
    }
  }

  /**
   * A transition matched nothing: 404 when the invitation is missing or the
   * user is not its `party` (same answer, so ids are not probeable), 410 when
   * it expired, otherwise 409.
   */
  private async throwNotTransitioned(
    id: string,
    party: InvitationParty,
    userId: string,
  ): Promise<never> {
    const invitation = await this.driverInvitationsRepository.findById(id);

    if (!invitation || toIdString(invitation[party]) !== normalizeId(userId)) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        INVITATION_NOT_FOUND,
      );
    }

    if (invitation.status === DriverInvitationStatus.EXPIRED) {
      throw fuelException(
        GoneException,
        FuelErrorCode.INVITE_EXPIRED,
        INVITATION_EXPIRED,
      );
    }

    throw fuelException(
      ConflictException,
      FuelErrorCode.CONFLICT,
      `Driver invitation already ${invitation.status}`,
    );
  }
}
