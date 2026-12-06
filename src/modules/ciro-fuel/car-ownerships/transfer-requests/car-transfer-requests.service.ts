import {
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession } from 'mongoose';
import { UsersService } from '../../../users/users.service';
import { normalizeId, toIdString } from '../../mapper.utils';
import { rethrowDuplicateKey } from '../../common/errors';
import { CursorQuery, Page } from '../../common/pagination';
import { CAR_NOT_FOUND } from '../../cars/consts/car.constants';
import { CarOwnershipsRepository } from '../car-ownerships.repository';
import {
  ALREADY_MAIN_OWNER,
  CAR_OWNER_CHANGED,
  NEW_OWNER_NOT_FOUND,
  ONLY_MAIN_OWNER_CAN_TRANSFER,
  TRANSFER_ALREADY_PENDING,
  TRANSFER_EXPIRED,
  TRANSFER_NOT_FOUND,
  TRANSFER_NOT_PENDING,
  TRANSFER_REQUEST_TTL_MS,
} from '../consts/car-ownership.constants';
import { TransferCarOwnershipDto } from '../dto/transfer-car-ownership.dto';
import {
  CarOwnershipLean,
  DEFAULT_OWNERSHIP_CATEGORY,
} from '../schema/car-ownership.schema';
import {
  CarTransferRequestsRepository,
  TransferParty,
} from './car-transfer-requests.repository';
import { CarTransferStatus } from './enum/car-transfer-status.enum';
import {
  CarTransferRequest,
  CarTransferRequestLean,
} from './schemas/car-transfer-request.schema';

/**
 * Moving a car's main ownership (`Car.owner`). The main owner sends a request;
 * the new owner accepts or rejects it, the sender may cancel it. An admin can
 * force a transfer without a request.
 */
@Injectable()
export class CarTransferRequestsService {
  constructor(
    private readonly transferRequestsRepository: CarTransferRequestsRepository,
    private readonly carOwnershipsRepository: CarOwnershipsRepository,
    private readonly usersService: UsersService,
  ) {}

  async create(
    carId: string,
    requesterId: string,
    dto: TransferCarOwnershipDto,
  ): Promise<CarTransferRequest> {
    const currentOwnerId =
      await this.carOwnershipsRepository.findCarOwnerId(carId);

    if (!currentOwnerId) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    if (currentOwnerId !== normalizeId(requesterId)) {
      throw new ForbiddenException(ONLY_MAIN_OWNER_CAN_TRANSFER);
    }

    const toOwnerId = await this.assertNewOwner(currentOwnerId, dto.newOwner);
    const now = new Date();

    await this.transferRequestsRepository.expireOverdueForCar(carId, now);

    // If the car changes owner before this is accepted, accepting fails with
    // 409: moveCar only matches the owner recorded here.
    try {
      return await this.transferRequestsRepository.create({
        car: carId,
        fromOwner: currentOwnerId,
        toOwner: toOwnerId,
        keepDrivers: dto.keepDrivers ?? false,
        expiresAt: new Date(now.getTime() + TRANSFER_REQUEST_TTL_MS),
      });
    } catch (error) {
      rethrowDuplicateKey(error, TRANSFER_ALREADY_PENDING);
    }
  }

  findSentPage(
    userId: string,
    query: CursorQuery,
  ): Promise<Page<CarTransferRequestLean>> {
    return this.transferRequestsRepository.findPage('fromOwner', userId, query);
  }

  findReceivedPage(
    userId: string,
    query: CursorQuery,
  ): Promise<Page<CarTransferRequestLean>> {
    return this.transferRequestsRepository.findPage('toOwner', userId, query);
  }

  /**
   * The new owner accepts. In one transaction: the request becomes ACCEPTED,
   * the car moves, ownerships move, and the car's open driver invitations
   * (the old owner's offers) are deleted. Drivers are kept or cleared as the
   * sender chose.
   */
  async acceptTransfer(
    id: string,
    userId: string,
  ): Promise<CarTransferRequestLean> {
    const now = new Date();

    const accepted = await this.carOwnershipsRepository.runInTransaction(
      async (session) => {
        const request = await this.transferRequestsRepository.transition(
          id,
          'toOwner',
          userId,
          CarTransferStatus.ACCEPTED,
          now,
          session,
        );

        // Nothing written yet, so returning commits an empty transaction.
        if (!request) return null;

        await this.applyTransfer(
          toIdString(request.car),
          toIdString(request.fromOwner),
          toIdString(request.toOwner),
          request.keepDrivers,
          session,
        );
        return request;
      },
    );

    if (!accepted) {
      return this.throwNotTransitioned(id, 'toOwner', userId, now);
    }

    return accepted;
  }

  async rejectTransfer(
    id: string,
    userId: string,
  ): Promise<CarTransferRequestLean> {
    const now = new Date();
    const rejected = await this.transferRequestsRepository.transition(
      id,
      'toOwner',
      userId,
      CarTransferStatus.REJECTED,
      now,
    );

    if (!rejected) {
      return this.throwNotTransitioned(id, 'toOwner', userId, now);
    }

    return rejected;
  }

  async cancelTransfer(
    id: string,
    userId: string,
  ): Promise<CarTransferRequestLean> {
    const now = new Date();
    const cancelled = await this.transferRequestsRepository.transition(
      id,
      'fromOwner',
      userId,
      CarTransferStatus.CANCELLED,
      now,
    );

    if (!cancelled) {
      return this.throwNotTransitioned(id, 'fromOwner', userId, now);
    }

    return cancelled;
  }

  /**
   * Admin: moves the car at once, with no request. A pending request for the
   * car is cancelled in the same transaction.
   */
  async adminTransfer(
    carId: string,
    dto: TransferCarOwnershipDto,
  ): Promise<CarOwnershipLean> {
    const currentOwnerId =
      await this.carOwnershipsRepository.findCarOwnerId(carId);

    if (!currentOwnerId) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    const toOwnerId = await this.assertNewOwner(currentOwnerId, dto.newOwner);

    return this.carOwnershipsRepository.runInTransaction(async (session) => {
      await this.transferRequestsRepository.cancelPendingForCar(carId, session);
      return this.applyTransfer(
        carId,
        currentOwnerId,
        toOwnerId,
        dto.keepDrivers ?? false,
        session,
      );
    });
  }

  /** Returns the new owner's id, normalized. */
  private async assertNewOwner(
    currentOwnerId: string,
    newOwner: string,
  ): Promise<string> {
    const toOwnerId = normalizeId(newOwner);

    if (toOwnerId === currentOwnerId) {
      throw new ConflictException(ALREADY_MAIN_OWNER);
    }

    if (!(await this.usersService.exists(toOwnerId))) {
      throw new NotFoundException(NEW_OWNER_NOT_FOUND);
    }

    return toOwnerId;
  }

  /** The transaction body shared by accept and the admin's forced transfer. */
  private async applyTransfer(
    carId: string,
    fromOwnerId: string,
    toOwnerId: string,
    keepDrivers: boolean,
    session: ClientSession,
  ): Promise<CarOwnershipLean> {
    const drivers = await this.transferRequestsRepository.moveCar(
      carId,
      fromOwnerId,
      toOwnerId,
      keepDrivers,
      session,
    );

    if (!drivers) {
      throw new ConflictException(CAR_OWNER_CHANGED);
    }

    const ownership = await this.carOwnershipsRepository.findOrCreate(
      toOwnerId,
      carId,
      DEFAULT_OWNERSHIP_CATEGORY,
      session,
    );
    await this.carOwnershipsRepository.deleteAllByCarAndOwner(
      carId,
      fromOwnerId,
      session,
    );
    // Open invitations are the old owner's offers; the new owner sends their own.
    await this.carOwnershipsRepository.deleteOpenInvitationsByCarId(
      carId,
      session,
    );

    if (keepDrivers) {
      await this.transferRequestsRepository.addOwnerDrivers(
        toOwnerId,
        drivers,
        session,
      );
    }

    return ownership;
  }

  /**
   * A transition matched nothing: 404 when the request is missing or the user
   * is not its `party` (same answer, so ids are not probeable), 410 when it
   * is overdue (and it is marked EXPIRED), otherwise 409.
   */
  private async throwNotTransitioned(
    id: string,
    party: TransferParty,
    userId: string,
    now: Date,
  ): Promise<never> {
    const request = await this.transferRequestsRepository.findById(id);

    if (!request || toIdString(request[party]) !== normalizeId(userId)) {
      throw new NotFoundException(TRANSFER_NOT_FOUND);
    }

    if (request.status === CarTransferStatus.EXPIRED) {
      throw new GoneException(TRANSFER_EXPIRED);
    }

    if (
      request.status === CarTransferStatus.PENDING &&
      request.expiresAt <= now
    ) {
      await this.transferRequestsRepository.markExpired(id);
      throw new GoneException(TRANSFER_EXPIRED);
    }

    throw new ConflictException(TRANSFER_NOT_PENDING);
  }
}
