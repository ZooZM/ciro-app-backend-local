import {
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { UsersService } from '../../../users/users.service';
import { CarOwnershipsRepository } from '../car-ownerships.repository';
import {
  ALREADY_MAIN_OWNER,
  CAR_OWNER_CHANGED,
  NEW_OWNER_NOT_FOUND,
  TRANSFER_ALREADY_PENDING,
  TRANSFER_EXPIRED,
  TRANSFER_NOT_FOUND,
  TRANSFER_NOT_PENDING,
  TRANSFER_REQUEST_TTL_MS,
} from '../consts/car-ownership.constants';
import {
  CarOwnershipLean,
  DEFAULT_OWNERSHIP_CATEGORY,
} from '../schema/car-ownership.schema';
import { CarTransferRequestsRepository } from './car-transfer-requests.repository';
import { CarTransferRequestsService } from './car-transfer-requests.service';
import { CarTransferStatus } from './enum/car-transfer-status.enum';
import { CarTransferRequestLean } from './schemas/car-transfer-request.schema';

describe('CarTransferRequestsService', () => {
  let service: CarTransferRequestsService;
  let transferRequestsRepository: {
    create: jest.Mock;
    findById: jest.Mock;
    findPage: jest.Mock;
    transition: jest.Mock;
    markExpired: jest.Mock;
    expireOverdueForCar: jest.Mock;
    cancelPendingForCar: jest.Mock;
    moveCar: jest.Mock;
    addOwnerDrivers: jest.Mock;
  };
  let carOwnershipsRepository: {
    findCarOwnerId: jest.Mock;
    findOrCreate: jest.Mock;
    deleteAllByCarAndOwner: jest.Mock;
    deleteOpenInvitationsByCarId: jest.Mock;
    runInTransaction: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  const session = {};

  const ownerId = '507f1f77bcf86cd799439011';
  const newOwnerId = '507f1f77bcf86cd799439099';
  const carId = '507f191e810c19729de860ea';
  const requestId = '507f1f77bcf86cd799439031';
  const driverId = new Types.ObjectId('507f1f77bcf86cd799439021');
  const now = new Date('2026-01-01T00:00:00.000Z');

  const request = (
    overrides: Partial<CarTransferRequestLean> = {},
  ): CarTransferRequestLean => ({
    _id: new Types.ObjectId(requestId),
    car: new Types.ObjectId(carId),
    fromOwner: new Types.ObjectId(ownerId),
    toOwner: new Types.ObjectId(newOwnerId),
    keepDrivers: false,
    status: CarTransferStatus.PENDING,
    expiresAt: new Date('2999-01-01T00:00:00.000Z'),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
  const newOwnership: CarOwnershipLean = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439041'),
    owner: new Types.ObjectId(newOwnerId),
    car: new Types.ObjectId(carId),
    category: DEFAULT_OWNERSHIP_CATEGORY,
    createdAt: now,
    updatedAt: now,
  };

  beforeEach(async () => {
    transferRequestsRepository = {
      create: jest.fn(),
      findById: jest.fn(),
      findPage: jest.fn(),
      transition: jest.fn(),
      markExpired: jest.fn(),
      expireOverdueForCar: jest.fn(),
      cancelPendingForCar: jest.fn(),
      moveCar: jest.fn(),
      addOwnerDrivers: jest.fn(),
    };
    carOwnershipsRepository = {
      findCarOwnerId: jest.fn(),
      findOrCreate: jest.fn().mockResolvedValue(newOwnership),
      deleteAllByCarAndOwner: jest.fn(),
      deleteOpenInvitationsByCarId: jest.fn(),
      runInTransaction: jest.fn((fn: (s: unknown) => unknown) => fn(session)),
    };
    usersService = { exists: jest.fn().mockResolvedValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarTransferRequestsService,
        {
          provide: CarTransferRequestsRepository,
          useValue: transferRequestsRepository,
        },
        {
          provide: CarOwnershipsRepository,
          useValue: carOwnershipsRepository,
        },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get(CarTransferRequestsService);
  });

  describe('create', () => {
    beforeEach(() => {
      carOwnershipsRepository.findCarOwnerId.mockResolvedValue(ownerId);
    });

    it('creates a pending request that expires after the TTL', async () => {
      const created = request();
      transferRequestsRepository.create.mockResolvedValue(created);
      const before = Date.now();

      await expect(
        service.create(carId, ownerId, { newOwner: newOwnerId }),
      ).resolves.toBe(created);

      const [arg] = transferRequestsRepository.create.mock.calls[0] as [
        { expiresAt: Date },
      ];
      expect(arg).toMatchObject({
        car: carId,
        fromOwner: ownerId,
        toOwner: newOwnerId,
        keepDrivers: false,
      });
      const ttl = arg.expiresAt.getTime() - before;
      expect(ttl).toBeGreaterThanOrEqual(TRANSFER_REQUEST_TTL_MS);
      expect(ttl).toBeLessThanOrEqual(
        TRANSFER_REQUEST_TTL_MS + (Date.now() - before),
      );
      // An overdue request would otherwise block the one-pending index.
      expect(
        transferRequestsRepository.expireOverdueForCar,
      ).toHaveBeenCalledWith(carId, expect.any(Date));
    });

    it('keeps the drivers when the sender asks', async () => {
      transferRequestsRepository.create.mockResolvedValue(request());

      await service.create(carId, ownerId, {
        newOwner: newOwnerId,
        keepDrivers: true,
      });

      expect(transferRequestsRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ keepDrivers: true }),
      );
    });

    it('answers 404 for a missing car', async () => {
      carOwnershipsRepository.findCarOwnerId.mockResolvedValue(null);

      await expect(
        service.create(carId, ownerId, { newOwner: newOwnerId }),
      ).rejects.toThrow(NotFoundException);
      expect(transferRequestsRepository.create).not.toHaveBeenCalled();
    });

    it('answers 403 to anyone but the main owner', async () => {
      await expect(
        service.create(carId, newOwnerId, { newOwner: newOwnerId }),
      ).rejects.toThrow(ForbiddenException);
      expect(transferRequestsRepository.create).not.toHaveBeenCalled();
    });

    it('answers 409 when the target is already the main owner', async () => {
      await expect(
        service.create(carId, ownerId, { newOwner: ownerId.toUpperCase() }),
      ).rejects.toThrow(new ConflictException(ALREADY_MAIN_OWNER));
    });

    it('answers 404 when the target user does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(
        service.create(carId, ownerId, { newOwner: newOwnerId }),
      ).rejects.toThrow(new NotFoundException(NEW_OWNER_NOT_FOUND));
    });

    it('answers 409 when the car already has a pending request', async () => {
      transferRequestsRepository.create.mockRejectedValue({ code: 11000 });

      await expect(
        service.create(carId, ownerId, { newOwner: newOwnerId }),
      ).rejects.toThrow(new ConflictException(TRANSFER_ALREADY_PENDING));
    });
  });

  describe('acceptTransfer', () => {
    it('moves the car and clears its drivers when keepDrivers is false', async () => {
      const accepted = request({ status: CarTransferStatus.ACCEPTED });
      transferRequestsRepository.transition.mockResolvedValue(accepted);
      transferRequestsRepository.moveCar.mockResolvedValue([]);

      await expect(service.acceptTransfer(requestId, newOwnerId)).resolves.toBe(
        accepted,
      );

      expect(transferRequestsRepository.transition).toHaveBeenCalledWith(
        requestId,
        'toOwner',
        newOwnerId,
        CarTransferStatus.ACCEPTED,
        expect.any(Date),
        session,
      );
      expect(transferRequestsRepository.moveCar).toHaveBeenCalledWith(
        carId,
        ownerId,
        newOwnerId,
        false,
        session,
      );
      expect(carOwnershipsRepository.findOrCreate).toHaveBeenCalledWith(
        newOwnerId,
        carId,
        DEFAULT_OWNERSHIP_CATEGORY,
        session,
      );
      expect(
        carOwnershipsRepository.deleteAllByCarAndOwner,
      ).toHaveBeenCalledWith(carId, ownerId, session);
      expect(
        carOwnershipsRepository.deleteOpenInvitationsByCarId,
      ).toHaveBeenCalledWith(carId, session);
      expect(transferRequestsRepository.addOwnerDrivers).not.toHaveBeenCalled();
    });

    it("hands kept drivers to the new owner's driver list", async () => {
      transferRequestsRepository.transition.mockResolvedValue(
        request({ status: CarTransferStatus.ACCEPTED, keepDrivers: true }),
      );
      transferRequestsRepository.moveCar.mockResolvedValue([driverId]);

      await service.acceptTransfer(requestId, newOwnerId);

      expect(transferRequestsRepository.moveCar).toHaveBeenCalledWith(
        carId,
        ownerId,
        newOwnerId,
        true,
        session,
      );
      expect(transferRequestsRepository.addOwnerDrivers).toHaveBeenCalledWith(
        newOwnerId,
        [driverId],
        session,
      );
    });

    it('answers 409 when the car changed owner since the request', async () => {
      transferRequestsRepository.transition.mockResolvedValue(
        request({ status: CarTransferStatus.ACCEPTED }),
      );
      transferRequestsRepository.moveCar.mockResolvedValue(null);

      await expect(
        service.acceptTransfer(requestId, newOwnerId),
      ).rejects.toThrow(new ConflictException(CAR_OWNER_CHANGED));
      expect(carOwnershipsRepository.findOrCreate).not.toHaveBeenCalled();
    });

    it('answers 410 and marks an overdue request expired', async () => {
      transferRequestsRepository.transition.mockResolvedValue(null);
      transferRequestsRepository.findById.mockResolvedValue(
        request({ expiresAt: now }),
      );

      await expect(
        service.acceptTransfer(requestId, newOwnerId),
      ).rejects.toThrow(new GoneException(TRANSFER_EXPIRED));
      expect(transferRequestsRepository.markExpired).toHaveBeenCalledWith(
        requestId,
      );
      expect(transferRequestsRepository.moveCar).not.toHaveBeenCalled();
    });

    it('answers 404 to a user who is not the recipient', async () => {
      transferRequestsRepository.transition.mockResolvedValue(null);
      transferRequestsRepository.findById.mockResolvedValue(request());

      await expect(service.acceptTransfer(requestId, ownerId)).rejects.toThrow(
        new NotFoundException(TRANSFER_NOT_FOUND),
      );
    });

    it('answers 404 for a missing request', async () => {
      transferRequestsRepository.transition.mockResolvedValue(null);
      transferRequestsRepository.findById.mockResolvedValue(null);

      await expect(
        service.acceptTransfer(requestId, newOwnerId),
      ).rejects.toThrow(new NotFoundException(TRANSFER_NOT_FOUND));
    });

    it('answers 409 for a request that was already answered', async () => {
      transferRequestsRepository.transition.mockResolvedValue(null);
      transferRequestsRepository.findById.mockResolvedValue(
        request({ status: CarTransferStatus.CANCELLED }),
      );

      await expect(
        service.acceptTransfer(requestId, newOwnerId),
      ).rejects.toThrow(new ConflictException(TRANSFER_NOT_PENDING));
      expect(transferRequestsRepository.markExpired).not.toHaveBeenCalled();
    });
  });

  describe('rejectTransfer', () => {
    it('rejects as the recipient', async () => {
      const rejected = request({ status: CarTransferStatus.REJECTED });
      transferRequestsRepository.transition.mockResolvedValue(rejected);

      await expect(service.rejectTransfer(requestId, newOwnerId)).resolves.toBe(
        rejected,
      );
      expect(transferRequestsRepository.transition).toHaveBeenCalledWith(
        requestId,
        'toOwner',
        newOwnerId,
        CarTransferStatus.REJECTED,
        expect.any(Date),
      );
      expect(transferRequestsRepository.moveCar).not.toHaveBeenCalled();
    });

    it('answers 410 for a request already marked expired', async () => {
      transferRequestsRepository.transition.mockResolvedValue(null);
      transferRequestsRepository.findById.mockResolvedValue(
        request({ status: CarTransferStatus.EXPIRED }),
      );

      await expect(
        service.rejectTransfer(requestId, newOwnerId),
      ).rejects.toThrow(GoneException);
    });
  });

  describe('cancelTransfer', () => {
    it('cancels as the sender', async () => {
      const cancelled = request({ status: CarTransferStatus.CANCELLED });
      transferRequestsRepository.transition.mockResolvedValue(cancelled);

      await expect(service.cancelTransfer(requestId, ownerId)).resolves.toBe(
        cancelled,
      );
      expect(transferRequestsRepository.transition).toHaveBeenCalledWith(
        requestId,
        'fromOwner',
        ownerId,
        CarTransferStatus.CANCELLED,
        expect.any(Date),
      );
    });

    it('answers 404 to the recipient', async () => {
      transferRequestsRepository.transition.mockResolvedValue(null);
      transferRequestsRepository.findById.mockResolvedValue(request());

      await expect(
        service.cancelTransfer(requestId, newOwnerId),
      ).rejects.toThrow(NotFoundException);
    });
  });

  it('lists sent and received requests by party', async () => {
    const page = { items: [request()], nextCursor: null };
    transferRequestsRepository.findPage.mockResolvedValue(page);

    await expect(service.findSentPage(ownerId, {})).resolves.toBe(page);
    await expect(service.findReceivedPage(newOwnerId, {})).resolves.toBe(page);
    expect(transferRequestsRepository.findPage).toHaveBeenNthCalledWith(
      1,
      'fromOwner',
      ownerId,
      {},
    );
    expect(transferRequestsRepository.findPage).toHaveBeenNthCalledWith(
      2,
      'toOwner',
      newOwnerId,
      {},
    );
  });

  describe('adminTransfer', () => {
    it('cancels the pending request and moves the car at once', async () => {
      carOwnershipsRepository.findCarOwnerId.mockResolvedValue(ownerId);
      transferRequestsRepository.moveCar.mockResolvedValue([driverId]);

      await expect(
        service.adminTransfer(carId, {
          newOwner: newOwnerId,
          keepDrivers: true,
        }),
      ).resolves.toBe(newOwnership);

      expect(
        transferRequestsRepository.cancelPendingForCar,
      ).toHaveBeenCalledWith(carId, session);
      expect(transferRequestsRepository.moveCar).toHaveBeenCalledWith(
        carId,
        ownerId,
        newOwnerId,
        true,
        session,
      );
      expect(transferRequestsRepository.addOwnerDrivers).toHaveBeenCalledWith(
        newOwnerId,
        [driverId],
        session,
      );
    });

    it('answers 404 for a missing car', async () => {
      carOwnershipsRepository.findCarOwnerId.mockResolvedValue(null);

      await expect(
        service.adminTransfer(carId, { newOwner: newOwnerId }),
      ).rejects.toThrow(NotFoundException);
      expect(carOwnershipsRepository.runInTransaction).not.toHaveBeenCalled();
    });
  });
});
