import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { UsersService } from '../../users/users.service';
import { CarOwnershipsRepository } from './car-ownerships.repository';
import { CarOwnershipsService } from './car-ownerships.service';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import { CarOwnership } from './schema/car-ownership.schema';

describe('CarOwnershipsService', () => {
  let service: CarOwnershipsService;
  let carOwnershipsRepository: {
    create: jest.Mock;
    findAllByOwnerId: jest.Mock;
    updateOwned: jest.Mock;
    delete: jest.Mock;
    findById: jest.Mock;
    findOwned: jest.Mock;
    countByCarId: jest.Mock;
    findCarOwnerId: jest.Mock;
    changeCarOwner: jest.Mock;
    findOrCreate: jest.Mock;
    deleteAllByCarAndOwner: jest.Mock;
    carExists: jest.Mock;
    lockCarAndFindOwnerId: jest.Mock;
    runInTransaction: jest.Mock;
  };
  const session = {};
  let usersService: { exists: jest.Mock };

  const ownerId = '507f1f77bcf86cd799439011';
  const createDto: CreateCarOwnershipDto = {
    owner: ownerId,
    car: '507f191e810c19729de860ea',
    category: 'personal',
  };
  const now = new Date('2026-01-01T00:00:00.000Z');
  const ownership: CarOwnership = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439013'),
    owner: new Types.ObjectId(ownerId),
    car: new Types.ObjectId(createDto.car),
    category: createDto.category,
    createdAt: now,
    updatedAt: now,
  };

  beforeEach(async () => {
    carOwnershipsRepository = {
      create: jest.fn(),
      findAllByOwnerId: jest.fn(),
      updateOwned: jest.fn(),
      delete: jest.fn(),
      findById: jest.fn(),
      findOwned: jest.fn(),
      countByCarId: jest.fn(),
      findCarOwnerId: jest.fn(),
      changeCarOwner: jest.fn(),
      findOrCreate: jest.fn(),
      deleteAllByCarAndOwner: jest.fn(),
      carExists: jest.fn(),
      lockCarAndFindOwnerId: jest.fn(),
      runInTransaction: jest.fn((fn: (s: unknown) => unknown) => fn(session)),
    };
    usersService = { exists: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarOwnershipsService,
        {
          provide: CarOwnershipsRepository,
          useValue: carOwnershipsRepository,
        },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get<CarOwnershipsService>(CarOwnershipsService);
  });

  describe('create', () => {
    it('creates an ownership when its owner and car exist', async () => {
      usersService.exists.mockResolvedValue(true);
      carOwnershipsRepository.carExists.mockResolvedValue(true);
      carOwnershipsRepository.create.mockResolvedValue(ownership);

      await expect(service.create(createDto)).resolves.toBe(ownership);
      expect(usersService.exists).toHaveBeenCalledWith(ownerId);
      expect(carOwnershipsRepository.create).toHaveBeenCalledWith(createDto);
    });

    it('rejects creation when its owner does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(service.create(createDto)).rejects.toThrow(
        new NotFoundException('Owner not found'),
      );
      expect(carOwnershipsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects creation when its car does not exist', async () => {
      usersService.exists.mockResolvedValue(true);
      carOwnershipsRepository.carExists.mockResolvedValue(false);

      await expect(service.create(createDto)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
      expect(carOwnershipsRepository.create).not.toHaveBeenCalled();
    });
  });

  it('lists ownerships by owner id', async () => {
    carOwnershipsRepository.findAllByOwnerId.mockResolvedValue([ownership]);

    await expect(service.findAllByOwnerId(ownerId)).resolves.toEqual([
      ownership,
    ]);
    expect(carOwnershipsRepository.findAllByOwnerId).toHaveBeenCalledWith(
      ownerId,
    );
  });

  describe('update', () => {
    const id = 'ownership-id';
    const updateDto: UpdateCarOwnershipDto = { category: 'commercial' };

    it('returns the updated ownership', async () => {
      carOwnershipsRepository.updateOwned.mockResolvedValue(ownership);

      await expect(service.updateOwned(id, ownerId, updateDto)).resolves.toBe(
        ownership,
      );
      expect(carOwnershipsRepository.updateOwned).toHaveBeenCalledWith(
        id,
        ownerId,
        updateDto,
      );
    });

    it('rejects when the user has no such ownership', async () => {
      carOwnershipsRepository.updateOwned.mockResolvedValue(null);

      await expect(
        service.updateOwned(id, ownerId, updateDto),
      ).rejects.toThrow(new NotFoundException('Ownership not found'));
    });
  });

  describe('remove', () => {
    const id = ownership._id.toString();

    const otherOwnerId = '507f1f77bcf86cd799439099';

    beforeEach(() => {
      carOwnershipsRepository.lockCarAndFindOwnerId.mockResolvedValue(
        otherOwnerId,
      );
    });

    it("keeps the main owner's ownership", async () => {
      carOwnershipsRepository.lockCarAndFindOwnerId.mockResolvedValue(ownerId);
      carOwnershipsRepository.findOwned.mockResolvedValue(ownership);
      carOwnershipsRepository.countByCarId.mockResolvedValue(2);

      await expect(service.removeOwned(id, ownerId)).rejects.toThrow(
        ConflictException,
      );
      expect(carOwnershipsRepository.delete).not.toHaveBeenCalled();
    });

    it("removes a non-main owner's ownership when the car has others", async () => {
      carOwnershipsRepository.findById.mockResolvedValue(ownership);
      carOwnershipsRepository.countByCarId.mockResolvedValue(2);
      carOwnershipsRepository.delete.mockResolvedValue(ownership);

      await expect(service.remove(id)).resolves.toBe(ownership);
      expect(carOwnershipsRepository.delete).toHaveBeenCalledWith(id, session);
    });

    it("keeps the car's only ownership", async () => {
      carOwnershipsRepository.findOwned.mockResolvedValue(ownership);
      carOwnershipsRepository.countByCarId.mockResolvedValue(1);

      await expect(service.removeOwned(id, ownerId)).rejects.toThrow(
        ConflictException,
      );
      expect(carOwnershipsRepository.delete).not.toHaveBeenCalled();
    });

    it('rejects removing an ownership the user does not have', async () => {
      carOwnershipsRepository.findOwned.mockResolvedValue(null);

      await expect(service.removeOwned(id, ownerId)).rejects.toThrow(
        new NotFoundException('Ownership not found'),
      );
      expect(carOwnershipsRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('transferMainOwnership', () => {
    const carId = createDto.car;
    const newOwnerId = '507f1f77bcf86cd799439099';

    it('moves the car and its ownership to the new owner', async () => {
      carOwnershipsRepository.findCarOwnerId.mockResolvedValue(ownerId);
      usersService.exists.mockResolvedValue(true);
      carOwnershipsRepository.changeCarOwner.mockResolvedValue(true);
      carOwnershipsRepository.findOrCreate.mockResolvedValue(ownership);

      await expect(
        service.transferMainOwnership(carId, ownerId, newOwnerId),
      ).resolves.toBe(ownership);
      expect(carOwnershipsRepository.changeCarOwner).toHaveBeenCalledWith(
        carId,
        ownerId,
        newOwnerId,
        session,
      );
      expect(
        carOwnershipsRepository.deleteAllByCarAndOwner,
      ).toHaveBeenCalledWith(carId, ownerId, session);
    });

    it('rejects anyone but the main owner', async () => {
      carOwnershipsRepository.findCarOwnerId.mockResolvedValue(ownerId);

      await expect(
        service.transferMainOwnership(carId, newOwnerId, newOwnerId),
      ).rejects.toThrow(ForbiddenException);
      expect(carOwnershipsRepository.changeCarOwner).not.toHaveBeenCalled();
    });
  });
});
