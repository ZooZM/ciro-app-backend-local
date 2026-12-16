import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CarsService } from '../cars/cars.service';
import { UsersService } from '../../users/users.service';
import { DriverInvitationsRepository } from './driver-invitations.repository';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';
import { DriverInvitationLean } from './schemas/driver-invitation.schema';
import {
  ACCEPT_CONFLICT_RETRY,
  DRIVERS_ALREADY_ON_CAR,
  INVITATION_ALREADY_PENDING,
  INVITATION_EXPIRED,
  INVITATION_NOT_FOUND,
  INVITATIONS_ALREADY_PENDING,
  MAX_ACCEPTED_TOO_HIGH,
  STALE_INVITATION,
} from './consts/driver-invitation.constants';

describe('DriverInvitationsService', () => {
  let service: DriverInvitationsService;
  let repository: {
    runInTransaction: jest.Mock;
    createBatch: jest.Mock;
    createMany: jest.Mock;
    findPendingDriverIds: jest.Mock;
    findPage: jest.Mock;
    findById: jest.Mock;
    delete: jest.Mock;
    deletePending: jest.Mock;
    transition: jest.Mock;
    markExpired: jest.Mock;
    takeBatchSlot: jest.Mock;
    expirePendingInBatch: jest.Mock;
    addDriverToCar: jest.Mock;
    addOwnerDriver: jest.Mock;
    findReceived: jest.Mock;
    findSent: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  let carsService: { findById: jest.Mock };
  const session = {};

  const id = '507f1f77bcf86cd799439099';
  const ownerId = '507f1f77bcf86cd799439011';
  const driverId = '507f191e810c19729de860ea';
  const driver2Id = '507f191e810c19729de860eb';
  const driver3Id = '507f191e810c19729de860ec';
  const strangerId = '507f1f77bcf86cd799439031';
  const carId = '507f1f77bcf86cd799439012';
  const batchId = new Types.ObjectId('507f1f77bcf86cd799439051');
  const createDto: CreateDriverInvitationDto = { driver: driverId, car: carId };
  const now = new Date('2026-01-01T00:00:00.000Z');
  const invitation = (
    overrides: Partial<DriverInvitationLean> = {},
  ): DriverInvitationLean => ({
    _id: new Types.ObjectId(id),
    owner: new Types.ObjectId(ownerId),
    driver: new Types.ObjectId(driverId),
    car: new Types.ObjectId(carId),
    status: DriverInvitationStatus.SENT,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
  const car = {
    _id: new Types.ObjectId(carId),
    owner: new Types.ObjectId(ownerId),
    drivers: [] as Types.ObjectId[],
  };

  beforeEach(async () => {
    repository = {
      runInTransaction: jest.fn((fn: (s: unknown) => unknown) => fn(session)),
      createBatch: jest.fn(),
      createMany: jest.fn(),
      findPendingDriverIds: jest.fn().mockResolvedValue([]),
      findPage: jest.fn(),
      findById: jest.fn(),
      delete: jest.fn(),
      deletePending: jest.fn(),
      transition: jest.fn(),
      markExpired: jest.fn(),
      takeBatchSlot: jest.fn(),
      expirePendingInBatch: jest.fn(),
      addDriverToCar: jest.fn().mockResolvedValue(true),
      addOwnerDriver: jest.fn(),
      findReceived: jest.fn(),
      findSent: jest.fn(),
    };
    usersService = { exists: jest.fn().mockResolvedValue(true) };
    carsService = { findById: jest.fn().mockResolvedValue(car) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DriverInvitationsService,
        { provide: DriverInvitationsRepository, useValue: repository },
        { provide: UsersService, useValue: usersService },
        { provide: CarsService, useValue: carsService },
      ],
    }).compile();

    service = module.get<DriverInvitationsService>(DriverInvitationsService);
  });

  describe('create', () => {
    it("invites a driver to the caller's car, with no batch", async () => {
      const created = invitation();
      repository.createMany.mockResolvedValue([created]);

      await expect(service.create(ownerId, createDto)).resolves.toBe(created);
      expect(usersService.exists).toHaveBeenCalledWith(driverId);
      expect(carsService.findById).toHaveBeenCalledWith(carId);
      expect(repository.createBatch).not.toHaveBeenCalled();
      expect(repository.createMany).toHaveBeenCalledWith(
        ownerId,
        carId,
        [driverId],
        undefined,
        session,
      );
    });

    it('rejects inviting yourself', async () => {
      await expect(service.create(driverId, createDto)).rejects.toThrow(
        BadRequestException,
      );
      expect(repository.createMany).not.toHaveBeenCalled();
    });

    it('rejects when the driver does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        new NotFoundException('Driver not found'),
      );
      expect(repository.createMany).not.toHaveBeenCalled();
    });

    it('rejects anyone but the main owner', async () => {
      await expect(service.create(strangerId, createDto)).rejects.toThrow(
        ForbiddenException,
      );
      expect(repository.createMany).not.toHaveBeenCalled();
    });

    it('rejects a driver already on the car', async () => {
      carsService.findById.mockResolvedValue({
        ...car,
        drivers: [new Types.ObjectId(driverId)],
      });

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        ConflictException,
      );
      expect(repository.createMany).not.toHaveBeenCalled();
    });

    it('rejects a driver with a pending invitation', async () => {
      repository.findPendingDriverIds.mockResolvedValue([
        new Types.ObjectId(driverId),
      ]);

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        new ConflictException(INVITATION_ALREADY_PENDING),
      );
      expect(repository.createMany).not.toHaveBeenCalled();
    });

    it('maps a lost insert race to a conflict', async () => {
      repository.createMany.mockRejectedValue({ code: 11000 });

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        new ConflictException(INVITATION_ALREADY_PENDING),
      );
    });
  });

  describe('createBatch', () => {
    const drivers = [driverId, driver2Id, driver3Id];

    it('creates a limited batch and its invitations in one transaction', async () => {
      const batch = { _id: batchId, maxAccepted: 2 };
      const invitations = [invitation({ batch: batchId })];
      repository.createBatch.mockResolvedValue(batch);
      repository.createMany.mockResolvedValue(invitations);

      await expect(
        service.createBatch(ownerId, { car: carId, drivers, maxAccepted: 2 }),
      ).resolves.toEqual({ batch, invitations });
      expect(repository.createBatch).toHaveBeenCalledWith(
        ownerId,
        carId,
        2,
        session,
      );
      expect(repository.createMany).toHaveBeenCalledWith(
        ownerId,
        carId,
        drivers,
        batchId,
        session,
      );
    });

    it('creates independent invitations without maxAccepted', async () => {
      repository.createMany.mockResolvedValue([]);

      await expect(
        service.createBatch(ownerId, { car: carId, drivers }),
      ).resolves.toEqual({ batch: null, invitations: [] });
      expect(repository.createBatch).not.toHaveBeenCalled();
    });

    it('rejects maxAccepted above the number of drivers', async () => {
      await expect(
        service.createBatch(ownerId, { car: carId, drivers, maxAccepted: 4 }),
      ).rejects.toThrow(new BadRequestException(MAX_ACCEPTED_TOO_HIGH));
    });

    it('rejects duplicate drivers, compared case-insensitively', async () => {
      await expect(
        service.createBatch(ownerId, {
          car: carId,
          drivers: [driverId, driverId.toUpperCase()],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('lists the drivers that do not exist', async () => {
      usersService.exists.mockImplementation((userId: string) =>
        Promise.resolve(userId !== driver2Id),
      );

      await expect(
        service.createBatch(ownerId, { car: carId, drivers }),
      ).rejects.toMatchObject({
        response: { data: { driverIds: [driver2Id] } },
      });
    });

    it('lists the drivers already on the car', async () => {
      carsService.findById.mockResolvedValue({
        ...car,
        drivers: [new Types.ObjectId(driver3Id)],
      });

      await expect(
        service.createBatch(ownerId, { car: carId, drivers }),
      ).rejects.toMatchObject({
        message: DRIVERS_ALREADY_ON_CAR,
        response: { data: { driverIds: [driver3Id] } },
      });
      expect(repository.createMany).not.toHaveBeenCalled();
    });

    it('lists the drivers with a pending invitation', async () => {
      repository.findPendingDriverIds.mockResolvedValue([
        new Types.ObjectId(driver2Id),
      ]);

      await expect(
        service.createBatch(ownerId, { car: carId, drivers }),
      ).rejects.toMatchObject({
        message: INVITATIONS_ALREADY_PENDING,
        response: { data: { driverIds: [driver2Id] } },
      });
    });
  });

  describe('lists', () => {
    const page = { items: [invitation()], nextCursor: null };

    beforeEach(() => {
      repository.findPage.mockResolvedValue(page);
    });

    it('lists a page of sent invitations, filtered by status', async () => {
      const query = { limit: 10, status: DriverInvitationStatus.SENT };

      await expect(service.findSentPage(ownerId, query)).resolves.toBe(page);
      expect(repository.findPage).toHaveBeenCalledWith(
        { owner: ownerId, status: DriverInvitationStatus.SENT },
        query,
      );
    });

    it('lists a page of received invitations', async () => {
      const query = { limit: 10 };

      await expect(service.findReceivedPage(driverId, query)).resolves.toBe(
        page,
      );
      expect(repository.findPage).toHaveBeenCalledWith(
        { driver: driverId, status: undefined },
        query,
      );
    });
  });

  describe('findOneFor', () => {
    beforeEach(() => {
      repository.findById.mockResolvedValue(invitation());
    });

    it.each([
      ['owner', ownerId],
      ['driver', driverId],
    ])('returns the invitation to its %s', async (_label, userId) => {
      await expect(service.findOneFor(id, userId)).resolves.toEqual(
        invitation(),
      );
    });

    it('hides the invitation from anyone else', async () => {
      await expect(service.findOneFor(id, strangerId)).rejects.toThrow(
        new NotFoundException(INVITATION_NOT_FOUND),
      );
    });
  });

  describe('acceptInvitation', () => {
    it('accepts and adds the driver to the car and the owner list', async () => {
      const accepted = invitation({ status: DriverInvitationStatus.ACCEPTED });
      repository.transition.mockResolvedValue(accepted);

      await expect(service.acceptInvitation(id, driverId)).resolves.toBe(
        accepted,
      );
      expect(repository.transition).toHaveBeenCalledWith(
        id,
        'driver',
        driverId,
        DriverInvitationStatus.ACCEPTED,
        session,
      );
      expect(repository.addDriverToCar).toHaveBeenCalledWith(
        accepted.car,
        accepted.owner,
        accepted.driver,
        session,
      );
      expect(repository.addOwnerDriver).toHaveBeenCalledWith(
        accepted.owner,
        accepted.driver,
        session,
      );
      expect(repository.takeBatchSlot).not.toHaveBeenCalled();
    });

    it('takes a batch slot and keeps the rest open below the limit', async () => {
      repository.transition.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.ACCEPTED, batch: batchId }),
      );
      repository.takeBatchSlot.mockResolvedValue({
        acceptedCount: 1,
        maxAccepted: 3,
      });

      await service.acceptInvitation(id, driverId);

      expect(repository.takeBatchSlot).toHaveBeenCalledWith(batchId, session);
      expect(repository.expirePendingInBatch).not.toHaveBeenCalled();
    });

    it("expires the batch's other invitations on the last slot", async () => {
      repository.transition.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.ACCEPTED, batch: batchId }),
      );
      repository.takeBatchSlot.mockResolvedValue({
        acceptedCount: 3,
        maxAccepted: 3,
      });

      await service.acceptInvitation(id, driverId);

      expect(repository.expirePendingInBatch).toHaveBeenCalledWith(
        batchId,
        session,
      );
      expect(repository.addDriverToCar).toHaveBeenCalled();
    });

    it('answers 410 and expires the invitation when the batch is full', async () => {
      repository.transition.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.ACCEPTED, batch: batchId }),
      );
      repository.takeBatchSlot.mockResolvedValue(null);

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new GoneException(INVITATION_EXPIRED),
      );
      expect(repository.markExpired).toHaveBeenCalledWith(id);
      expect(repository.addDriverToCar).not.toHaveBeenCalled();
    });

    it('answers 409 and expires a stale invitation after a car transfer', async () => {
      repository.transition.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.ACCEPTED }),
      );
      repository.addDriverToCar.mockResolvedValue(false);

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new ConflictException(STALE_INVITATION),
      );
      expect(repository.markExpired).toHaveBeenCalledWith(id);
      expect(repository.addOwnerDriver).not.toHaveBeenCalled();
    });

    it('maps a concurrent owner-list insert to a retryable conflict', async () => {
      repository.transition.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.ACCEPTED }),
      );
      repository.addOwnerDriver.mockRejectedValue({ code: 11000 });

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new ConflictException(ACCEPT_CONFLICT_RETRY),
      );
      expect(repository.markExpired).not.toHaveBeenCalled();
    });

    it('answers 410 for an expired invitation', async () => {
      repository.transition.mockResolvedValue(null);
      repository.findById.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.EXPIRED }),
      );

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new GoneException(INVITATION_EXPIRED),
      );
    });

    it.each([
      ['the owner', ownerId],
      ['a stranger', strangerId],
    ])('hides the invitation from %s', async (_label, userId) => {
      repository.transition.mockResolvedValue(null);
      repository.findById.mockResolvedValue(invitation());

      await expect(service.acceptInvitation(id, userId)).rejects.toThrow(
        new NotFoundException(INVITATION_NOT_FOUND),
      );
    });

    it('answers 404 for a missing invitation', async () => {
      repository.transition.mockResolvedValue(null);
      repository.findById.mockResolvedValue(null);

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new NotFoundException(INVITATION_NOT_FOUND),
      );
    });

    it.each([DriverInvitationStatus.ACCEPTED, DriverInvitationStatus.REJECTED])(
      'answers 409 when the invitation is already %s',
      async (status) => {
        repository.transition.mockResolvedValue(null);
        repository.findById.mockResolvedValue(invitation({ status }));

        await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
          new ConflictException(`Driver invitation already ${status}`),
        );
      },
    );
  });

  describe('rejectInvitation', () => {
    it('rejects a sent invitation as the driver', async () => {
      const rejected = invitation({ status: DriverInvitationStatus.REJECTED });
      repository.transition.mockResolvedValue(rejected);

      await expect(service.rejectInvitation(id, driverId)).resolves.toBe(
        rejected,
      );
      expect(repository.transition).toHaveBeenCalledWith(
        id,
        'driver',
        driverId,
        DriverInvitationStatus.REJECTED,
      );
      expect(repository.addOwnerDriver).not.toHaveBeenCalled();
    });

    it('hides the invitation from anyone but the driver', async () => {
      repository.transition.mockResolvedValue(null);
      repository.findById.mockResolvedValue(invitation());

      await expect(service.rejectInvitation(id, ownerId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('cancelInvitation', () => {
    it('lets the owner withdraw a sent invitation', async () => {
      const deleted = invitation();
      repository.deletePending.mockResolvedValue(deleted);

      await expect(service.cancelInvitation(id, ownerId)).resolves.toBe(
        deleted,
      );
      expect(repository.deletePending).toHaveBeenCalledWith(id, ownerId);
    });

    it('hides the invitation from the driver', async () => {
      repository.deletePending.mockResolvedValue(null);
      repository.findById.mockResolvedValue(invitation());

      await expect(service.cancelInvitation(id, driverId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('keeps an answered invitation', async () => {
      repository.deletePending.mockResolvedValue(null);
      repository.findById.mockResolvedValue(
        invitation({ status: DriverInvitationStatus.ACCEPTED }),
      );

      await expect(service.cancelInvitation(id, ownerId)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('admin', () => {
    it('lists a page of all invitations', async () => {
      const page = { items: [invitation()], nextCursor: null };
      repository.findPage.mockResolvedValue(page);

      await expect(service.findPage({})).resolves.toBe(page);
      expect(repository.findPage).toHaveBeenCalledWith(
        { status: undefined },
        {},
      );
    });

    it('removes any invitation', async () => {
      const removed = invitation();
      repository.delete.mockResolvedValue(removed);

      await expect(service.remove(id)).resolves.toBe(removed);
    });

    it('throws when removing a missing invitation', async () => {
      repository.delete.mockResolvedValue(null);

      await expect(service.remove(id)).rejects.toThrow(
        new NotFoundException(INVITATION_NOT_FOUND),
      );
    });
  });

  describe('B-08 error codes', () => {
    it('a driver with an open invitation is 409 FUEL_INVITE_EXISTS with the driver ids', async () => {
      repository.findPendingDriverIds.mockResolvedValue([
        new Types.ObjectId(driverId),
      ]);

      const err = await service.create(ownerId, createDto).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_INVITE_EXISTS',
        message: INVITATION_ALREADY_PENDING,
        data: { driverIds: [driverId] },
      });
    });

    it('the unique index turns a lost race into the same 409', async () => {
      repository.createMany.mockRejectedValue({ code: 11000 });

      const err = await service.create(ownerId, createDto).catch((e) => e);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_INVITE_EXISTS',
      });
    });

    it('anyone but the main owner is 403 FUEL_NOT_CAR_OWNER', async () => {
      const err = await service.create(strangerId, createDto).catch((e) => e);
      expect((err as ForbiddenException).getResponse()).toMatchObject({
        error: 'FUEL_NOT_CAR_OWNER',
      });
    });
  });

  describe('B-06 lists', () => {
    it('received is filtered by the JWT user', async () => {
      const list = [invitation()];
      repository.findReceived.mockResolvedValue(list);
      await expect(service.findReceived(driverId)).resolves.toBe(list);
      expect(repository.findReceived).toHaveBeenCalledWith(driverId);
    });

    it('sent is filtered by the JWT user', async () => {
      const list = [invitation()];
      repository.findSent.mockResolvedValue(list);
      await expect(service.findSent(ownerId)).resolves.toBe(list);
      expect(repository.findSent).toHaveBeenCalledWith(ownerId);
    });
  });
});
