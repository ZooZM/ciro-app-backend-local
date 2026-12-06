import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { UsersService } from '../../users/users.service';
import { OwnerDriversRepository } from './owner-drivers.repository';
import {
  DRIVER_NOT_ASSIGNED,
  DUPLICATE_DRIVERS,
  OWNER_CANNOT_BE_DRIVER,
  OWNER_DRIVERS_ALREADY_EXIST,
  OWNER_DRIVERS_NOT_FOUND,
  OwnerDriversService,
} from './owner-drivers.service';
import { OwnerDrivers } from './schemas/owner-drivers.schema';

describe('OwnerDriversService', () => {
  let service: OwnerDriversService;
  let ownerDriversRepository: {
    create: jest.Mock;
    findPage: jest.Mock;
    findById: jest.Mock;
    findByOwnerId: jest.Mock;
    existsByOwnerId: jest.Mock;
    addDriver: jest.Mock;
    removeDriver: jest.Mock;
    delete: jest.Mock;
    findOwnersByDriverId: jest.Mock;
    pullDriversFromOwnerCars: jest.Mock;
    runInTransaction: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  const session = {};

  const id = '507f1f77bcf86cd799439099';
  const ownerId = '507f1f77bcf86cd799439011';
  const driverId = '507f191e810c19729de860ea';
  const otherDriverId = '507f1f77bcf86cd799439013';
  const now = new Date('2026-01-01T00:00:00.000Z');
  const ownerDrivers: OwnerDrivers = {
    _id: new Types.ObjectId(id),
    owner: new Types.ObjectId(ownerId),
    drivers: [new Types.ObjectId(driverId)],
    createdAt: now,
    updatedAt: now,
  };
  const duplicateKeyError = Object.assign(new Error('E11000 duplicate key'), {
    code: 11000,
  });

  beforeEach(async () => {
    ownerDriversRepository = {
      create: jest.fn().mockResolvedValue(ownerDrivers),
      findPage: jest.fn(),
      findById: jest.fn(),
      findByOwnerId: jest.fn(),
      existsByOwnerId: jest.fn().mockResolvedValue(null),
      addDriver: jest.fn().mockResolvedValue(ownerDrivers),
      removeDriver: jest.fn(),
      delete: jest.fn(),
      findOwnersByDriverId: jest.fn(),
      pullDriversFromOwnerCars: jest.fn(),
      runInTransaction: jest.fn((fn: (s: unknown) => unknown) => fn(session)),
    };
    usersService = { exists: jest.fn().mockResolvedValue(true) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OwnerDriversService,
        { provide: OwnerDriversRepository, useValue: ownerDriversRepository },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get<OwnerDriversService>(OwnerDriversService);
  });

  describe('create', () => {
    it('creates the list when owner and drivers exist', async () => {
      await expect(
        service.create({ owner: ownerId, drivers: [driverId] }),
      ).resolves.toBe(ownerDrivers);

      expect(usersService.exists).toHaveBeenCalledWith(ownerId);
      expect(usersService.exists).toHaveBeenCalledWith(driverId);
      expect(ownerDriversRepository.existsByOwnerId).toHaveBeenCalledWith(
        ownerId,
      );
      expect(ownerDriversRepository.create).toHaveBeenCalledWith(ownerId, [
        driverId,
      ]);
    });

    it('creates an empty list when drivers is omitted', async () => {
      await service.create({ owner: ownerId });

      expect(usersService.exists).toHaveBeenCalledTimes(1);
      expect(ownerDriversRepository.create).toHaveBeenCalledWith(ownerId, []);
    });

    it('normalizes id case before saving', async () => {
      await service.create({
        owner: ownerId.toUpperCase(),
        drivers: [driverId.toUpperCase()],
      });

      expect(ownerDriversRepository.create).toHaveBeenCalledWith(ownerId, [
        driverId,
      ]);
    });

    it('rejects drivers that differ only by case as duplicates', async () => {
      await expect(
        service.create({
          owner: ownerId,
          drivers: [driverId, driverId.toUpperCase()],
        }),
      ).rejects.toThrow(new BadRequestException(DUPLICATE_DRIVERS));
      expect(ownerDriversRepository.create).not.toHaveBeenCalled();
    });

    it('rejects the owner listed as their own driver', async () => {
      await expect(
        service.create({ owner: ownerId, drivers: [driverId, ownerId] }),
      ).rejects.toThrow(new BadRequestException(OWNER_CANNOT_BE_DRIVER));
      expect(usersService.exists).not.toHaveBeenCalled();
      expect(ownerDriversRepository.create).not.toHaveBeenCalled();
    });

    it('throws when the owner does not exist', async () => {
      usersService.exists.mockResolvedValueOnce(false);

      await expect(
        service.create({ owner: ownerId, drivers: [driverId] }),
      ).rejects.toThrow(new NotFoundException('Owner not found'));
      expect(ownerDriversRepository.create).not.toHaveBeenCalled();
    });

    it('lists every missing driver', async () => {
      usersService.exists.mockImplementation((userId: string) =>
        Promise.resolve(userId === ownerId),
      );

      await expect(
        service.create({ owner: ownerId, drivers: [driverId, otherDriverId] }),
      ).rejects.toThrow(
        new NotFoundException(
          `Drivers not found: ${driverId}, ${otherDriverId}`,
        ),
      );
      expect(ownerDriversRepository.create).not.toHaveBeenCalled();
    });

    it('throws a conflict when the owner already has a list', async () => {
      ownerDriversRepository.existsByOwnerId.mockResolvedValue({
        _id: new Types.ObjectId(id),
      });

      await expect(
        service.create({ owner: ownerId, drivers: [driverId] }),
      ).rejects.toThrow(new ConflictException(OWNER_DRIVERS_ALREADY_EXIST));
      expect(ownerDriversRepository.create).not.toHaveBeenCalled();
    });

    it('maps a duplicate-key race on create to a conflict', async () => {
      ownerDriversRepository.create.mockRejectedValue(duplicateKeyError);

      await expect(
        service.create({ owner: ownerId, drivers: [driverId] }),
      ).rejects.toThrow(new ConflictException(OWNER_DRIVERS_ALREADY_EXIST));
    });

    it('rethrows other repository errors', async () => {
      const error = new Error('connection lost');
      ownerDriversRepository.create.mockRejectedValue(error);

      await expect(service.create({ owner: ownerId })).rejects.toBe(error);
    });
  });

  it('lists a page of owner drivers', async () => {
    const query = { limit: 10 };
    const page = { items: [ownerDrivers], nextCursor: null };
    ownerDriversRepository.findPage.mockResolvedValue(page);

    await expect(service.findPage(query)).resolves.toBe(page);
    expect(ownerDriversRepository.findPage).toHaveBeenCalledWith(query);
  });

  describe('findOne', () => {
    it('returns the list when found', async () => {
      ownerDriversRepository.findById.mockResolvedValue(ownerDrivers);

      await expect(service.findOne(id)).resolves.toBe(ownerDrivers);
      expect(ownerDriversRepository.findById).toHaveBeenCalledWith(id);
    });

    it('throws when not found', async () => {
      ownerDriversRepository.findById.mockResolvedValue(null);

      await expect(service.findOne(id)).rejects.toThrow(
        new NotFoundException(OWNER_DRIVERS_NOT_FOUND),
      );
    });
  });

  describe('findByOwnerId', () => {
    it('returns the owner list when found', async () => {
      ownerDriversRepository.findByOwnerId.mockResolvedValue(ownerDrivers);

      await expect(service.findByOwnerId(ownerId)).resolves.toBe(ownerDrivers);
      expect(ownerDriversRepository.findByOwnerId).toHaveBeenCalledWith(
        ownerId,
      );
    });

    it('throws when the owner has no list', async () => {
      ownerDriversRepository.findByOwnerId.mockResolvedValue(null);

      await expect(service.findByOwnerId(ownerId)).rejects.toThrow(
        new NotFoundException(OWNER_DRIVERS_NOT_FOUND),
      );
    });
  });

  describe('addDriver', () => {
    it('adds the driver when owner and driver exist', async () => {
      await expect(service.addDriver(ownerId, driverId)).resolves.toBe(
        ownerDrivers,
      );

      expect(usersService.exists).toHaveBeenCalledWith(ownerId);
      expect(usersService.exists).toHaveBeenCalledWith(driverId);
      expect(ownerDriversRepository.addDriver).toHaveBeenCalledWith(
        ownerId,
        driverId,
      );
    });

    it('rejects adding the owner as their own driver', async () => {
      await expect(
        service.addDriver(ownerId, ownerId.toUpperCase()),
      ).rejects.toThrow(new BadRequestException(OWNER_CANNOT_BE_DRIVER));
      expect(ownerDriversRepository.addDriver).not.toHaveBeenCalled();
    });

    it('throws when the owner does not exist', async () => {
      usersService.exists.mockResolvedValueOnce(false);

      await expect(service.addDriver(ownerId, driverId)).rejects.toThrow(
        new NotFoundException('Owner not found'),
      );
      expect(ownerDriversRepository.addDriver).not.toHaveBeenCalled();
    });

    it('throws when the driver does not exist', async () => {
      usersService.exists
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      await expect(service.addDriver(ownerId, driverId)).rejects.toThrow(
        new NotFoundException('Driver not found'),
      );
      expect(ownerDriversRepository.addDriver).not.toHaveBeenCalled();
    });
  });

  describe('removeDriver', () => {
    beforeEach(() => {
      ownerDriversRepository.findByOwnerId.mockResolvedValue(ownerDrivers);
    });

    it("removes an assigned driver from the list and the owner's cars", async () => {
      const updated = { ...ownerDrivers, drivers: [] };
      ownerDriversRepository.removeDriver.mockResolvedValue(updated);

      await expect(service.removeDriver(ownerId, driverId)).resolves.toBe(
        updated,
      );
      expect(ownerDriversRepository.removeDriver).toHaveBeenCalledWith(
        ownerId,
        driverId,
        session,
      );
      expect(
        ownerDriversRepository.pullDriversFromOwnerCars,
      ).toHaveBeenCalledWith(ownerId, [driverId], session);
    });

    it('throws when the owner has no list', async () => {
      ownerDriversRepository.findByOwnerId.mockResolvedValue(null);

      await expect(service.removeDriver(ownerId, driverId)).rejects.toThrow(
        new NotFoundException(OWNER_DRIVERS_NOT_FOUND),
      );
      expect(ownerDriversRepository.removeDriver).not.toHaveBeenCalled();
    });

    it('throws when the driver is not assigned to the owner', async () => {
      await expect(
        service.removeDriver(ownerId, otherDriverId),
      ).rejects.toThrow(new NotFoundException(DRIVER_NOT_ASSIGNED));
      expect(ownerDriversRepository.removeDriver).not.toHaveBeenCalled();
    });

    it('throws when the list is deleted before the update', async () => {
      ownerDriversRepository.removeDriver.mockResolvedValue(null);

      await expect(service.removeDriver(ownerId, driverId)).rejects.toThrow(
        new NotFoundException(OWNER_DRIVERS_NOT_FOUND),
      );
    });
  });

  describe('remove', () => {
    it("returns the removed list and takes its drivers off the owner's cars", async () => {
      ownerDriversRepository.delete.mockResolvedValue(ownerDrivers);

      await expect(service.remove(id)).resolves.toBe(ownerDrivers);
      expect(ownerDriversRepository.delete).toHaveBeenCalledWith(id, session);
      expect(
        ownerDriversRepository.pullDriversFromOwnerCars,
      ).toHaveBeenCalledWith(ownerId, [driverId], session);
    });

    it('throws when not found', async () => {
      ownerDriversRepository.delete.mockResolvedValue(null);

      await expect(service.remove(id)).rejects.toThrow(
        new NotFoundException(OWNER_DRIVERS_NOT_FOUND),
      );
      expect(
        ownerDriversRepository.pullDriversFromOwnerCars,
      ).not.toHaveBeenCalled();
    });
  });

  describe('findDriverIds', () => {
    it("returns the owner's driver ids", async () => {
      ownerDriversRepository.findByOwnerId.mockResolvedValue(ownerDrivers);

      await expect(service.findDriverIds(ownerId)).resolves.toEqual([driverId]);
    });

    it('returns an empty list when the owner has none', async () => {
      ownerDriversRepository.findByOwnerId.mockResolvedValue(null);

      await expect(service.findDriverIds(ownerId)).resolves.toEqual([]);
    });
  });

  it('returns the owners a driver drives for', async () => {
    ownerDriversRepository.findOwnersByDriverId.mockResolvedValue([
      { owner: ownerDrivers.owner },
    ]);

    await expect(service.findOwnerIds(driverId)).resolves.toEqual([ownerId]);
    expect(ownerDriversRepository.findOwnersByDriverId).toHaveBeenCalledWith(
      driverId,
    );
  });
});
