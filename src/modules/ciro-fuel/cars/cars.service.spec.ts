import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { UsersService } from '../../users/users.service';
import { CarsRepository } from './cars.repository';
import { CarsService } from './cars.service';
import { CarOwnershipsService } from '../car-ownerships/car-ownerships.service';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { VehicleCategory } from './enum/vehicle-category.enum';
import { Car } from './schemas/car.schema';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';

describe('CarsService', () => {
  let service: CarsService;
  let carsRepository: {
    create: jest.Mock;
    findAllByOwnerId: jest.Mock;
    findAllByDriverId: jest.Mock;
    findById: jest.Mock;
    updateOwned: jest.Mock;
    remove: jest.Mock;
    removeOwned: jest.Mock;
    removeDriver: jest.Mock;
    adminUpdate: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  let carOwnershipsService: {
    createForNewCar: jest.Mock;
    removeAllByCarId: jest.Mock;
    runInTransaction: jest.Mock;
    hasOwnership: jest.Mock;
  };
  const session = {};

  const ownerId = '507f1f77bcf86cd799439011';
  const driverId = '507f1f77bcf86cd799439021';
  const strangerId = '507f1f77bcf86cd799439031';
  const carId = '507f1f77bcf86cd799439012';
  const now = new Date('2026-01-01T00:00:00.000Z');
  const car: Car = {
    _id: new Types.ObjectId(carId),
    model: 'Camry',
    brand: 'Toyota',
    licensePlate: 'ABC1234',
    vehicleCategory: VehicleCategory.SEDAN,
    fuelType: FuelTypes.GASOLINE_91,
    lifeTimeKilometers: 12000,
    image: 'https://example.com/car.jpg',
    isActive: true,
    owner: new Types.ObjectId(ownerId),
    drivers: [new Types.ObjectId(driverId)],
    isGpsEnabled: false,
    tankCapacity: 60,
    createdAt: now,
    updatedAt: now,
  };
  const createCarDto: CreateCarDto = {
    model: car.model,
    brand: car.brand,
    licensePlate: car.licensePlate,
    vehicleCategory: car.vehicleCategory,
    fuelType: car.fuelType,
    lifeTimeKilometers: car.lifeTimeKilometers,
    image: car.image,
    isActive: true,
    owner: ownerId,
    tankCapacity: car.tankCapacity,
  };

  beforeEach(async () => {
    carsRepository = {
      create: jest.fn(),
      findAllByOwnerId: jest.fn(),
      findAllByDriverId: jest.fn(),
      findById: jest.fn(),
      updateOwned: jest.fn(),
      remove: jest.fn(),
      removeOwned: jest.fn(),
      removeDriver: jest.fn(),
      adminUpdate: jest.fn(),
    };
    usersService = { exists: jest.fn() };
    carOwnershipsService = {
      createForNewCar: jest.fn(),
      removeAllByCarId: jest.fn(),
      runInTransaction: jest.fn((fn: (s: unknown) => unknown) => fn(session)),
      hasOwnership: jest.fn().mockResolvedValue(false),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarsService,
        { provide: CarOwnershipsService, useValue: carOwnershipsService },
        { provide: CarsRepository, useValue: carsRepository },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get<CarsService>(CarsService);
  });

  describe('create', () => {
    it('creates a car and its ownership in one transaction', async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.create.mockResolvedValue(car);

      await expect(service.create(createCarDto)).resolves.toBe(car);
      expect(carsRepository.create).toHaveBeenCalledWith(createCarDto, session);
      expect(carOwnershipsService.createForNewCar).toHaveBeenCalledWith(
        ownerId,
        carId,
        session,
      );
    });

    it('fails the transaction when the ownership cannot be created', async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.create.mockResolvedValue(car);
      carOwnershipsService.createForNewCar.mockRejectedValue(new Error('boom'));

      await expect(service.create(createCarDto)).rejects.toThrow('boom');
    });

    it('rejects creation when its owner does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(service.create(createCarDto)).rejects.toThrow(
        new NotFoundException('Owner not found'),
      );
      expect(carsRepository.create).not.toHaveBeenCalled();
    });
  });

  describe('findAllByOwnerId', () => {
    it('returns the owner cars when the owner exists', async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.findAllByOwnerId.mockResolvedValue([car]);

      await expect(service.findAllByOwnerId(ownerId)).resolves.toEqual([car]);
      expect(carsRepository.findAllByOwnerId).toHaveBeenCalledWith(ownerId);
    });

    it('rejects when the owner does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(service.findAllByOwnerId(ownerId)).rejects.toThrow(
        new NotFoundException('Owner not found'),
      );
      expect(carsRepository.findAllByOwnerId).not.toHaveBeenCalled();
    });
  });

  it('lists the cars a user drives', async () => {
    carsRepository.findAllByDriverId.mockResolvedValue([car]);

    await expect(service.findAllByDriverId(driverId)).resolves.toEqual([car]);
    expect(carsRepository.findAllByDriverId).toHaveBeenCalledWith(driverId);
  });

  describe('findViewable', () => {
    beforeEach(() => {
      carsRepository.findById.mockResolvedValue(car);
    });

    it.each([
      ['main owner', ownerId],
      ['driver', driverId],
    ])('returns the car to its %s', async (_label, userId) => {
      await expect(service.findViewable(carId, userId)).resolves.toBe(car);
    });

    it('returns the car to a co-owner', async () => {
      carOwnershipsService.hasOwnership.mockResolvedValue(true);

      await expect(service.findViewable(carId, strangerId)).resolves.toBe(car);
      expect(carOwnershipsService.hasOwnership).toHaveBeenCalledWith(
        strangerId,
        carId,
      );
    });

    it('hides the car from anyone else', async () => {
      await expect(service.findViewable(carId, strangerId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('rejects when the car is missing', async () => {
      carsRepository.findById.mockResolvedValue(null);

      await expect(service.findViewable(carId, ownerId)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
    });
  });

  describe('updateOwned', () => {
    const updateCarDto: UpdateCarDto = { model: 'Corolla' };

    beforeEach(() => {
      carsRepository.findById.mockResolvedValue(car);
    });

    it('updates the car for its main owner', async () => {
      carsRepository.updateOwned.mockResolvedValue(car);

      await expect(
        service.updateOwned(carId, ownerId, updateCarDto),
      ).resolves.toBe(car);
      expect(carsRepository.updateOwned).toHaveBeenCalledWith(
        carId,
        ownerId,
        updateCarDto,
      );
    });

    it('forbids a driver', async () => {
      await expect(
        service.updateOwned(carId, driverId, updateCarDto),
      ).rejects.toThrow(ForbiddenException);
      expect(carsRepository.updateOwned).not.toHaveBeenCalled();
    });

    it('forbids a co-owner', async () => {
      carOwnershipsService.hasOwnership.mockResolvedValue(true);

      await expect(
        service.updateOwned(carId, strangerId, updateCarDto),
      ).rejects.toThrow(ForbiddenException);
      expect(carsRepository.updateOwned).not.toHaveBeenCalled();
    });

    it('hides the car from anyone else', async () => {
      await expect(
        service.updateOwned(carId, strangerId, updateCarDto),
      ).rejects.toThrow(NotFoundException);
      expect(carsRepository.updateOwned).not.toHaveBeenCalled();
    });
  });

  describe('removeOwned', () => {
    beforeEach(() => {
      carsRepository.findById.mockResolvedValue(car);
    });

    it('removes the car and its ownerships in one transaction', async () => {
      carsRepository.removeOwned.mockResolvedValue(car);

      await expect(service.removeOwned(carId, ownerId)).resolves.toBe(car);
      expect(carsRepository.removeOwned).toHaveBeenCalledWith(
        carId,
        ownerId,
        session,
      );
      expect(carOwnershipsService.removeAllByCarId).toHaveBeenCalledWith(
        carId,
        session,
      );
    });

    it('forbids a driver', async () => {
      await expect(service.removeOwned(carId, driverId)).rejects.toThrow(
        ForbiddenException,
      );
      expect(carsRepository.removeOwned).not.toHaveBeenCalled();
    });
  });

  describe('removeDriver', () => {
    beforeEach(() => {
      carsRepository.findById.mockResolvedValue(car);
    });

    it('removes a driver from the car', async () => {
      carsRepository.removeDriver.mockResolvedValue(car);

      await expect(
        service.removeDriver(carId, ownerId, driverId),
      ).resolves.toBe(car);
      expect(carsRepository.removeDriver).toHaveBeenCalledWith(
        carId,
        ownerId,
        driverId,
      );
    });

    it('rejects a driver who is not on the car', async () => {
      await expect(
        service.removeDriver(carId, ownerId, strangerId),
      ).rejects.toThrow(new NotFoundException('Driver is not assigned to this car'));
      expect(carsRepository.removeDriver).not.toHaveBeenCalled();
    });

    it('forbids the driver removing themselves', async () => {
      await expect(
        service.removeDriver(carId, driverId, driverId),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('adminUpdate', () => {
    const adminUpdateCarDto: AdminUpdateCarDto = { isGpsEnabled: true };

    it('returns the updated car', async () => {
      carsRepository.adminUpdate.mockResolvedValue(car);

      await expect(
        service.adminUpdate(carId, adminUpdateCarDto),
      ).resolves.toBe(car);
      expect(carsRepository.adminUpdate).toHaveBeenCalledWith(
        carId,
        adminUpdateCarDto,
      );
    });

    it('rejects when the car is missing', async () => {
      carsRepository.adminUpdate.mockResolvedValue(null);

      await expect(
        service.adminUpdate(carId, adminUpdateCarDto),
      ).rejects.toThrow(new NotFoundException('Car not found'));
    });
  });

  describe('adminRemove', () => {
    it('removes any car and its ownerships in one transaction', async () => {
      carsRepository.remove.mockResolvedValue(car);

      await expect(service.adminRemove(carId)).resolves.toBe(car);
      expect(carsRepository.remove).toHaveBeenCalledWith(carId, session);
      expect(carOwnershipsService.removeAllByCarId).toHaveBeenCalledWith(
        carId,
        session,
      );
    });

    it('rejects when the car is missing', async () => {
      carsRepository.remove.mockResolvedValue(null);

      await expect(service.adminRemove(carId)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
      expect(carOwnershipsService.removeAllByCarId).not.toHaveBeenCalled();
    });
  });
});
