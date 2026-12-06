import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  GPS_ID_TAKEN,
  LICENSE_PLATE_TAKEN,
  NFC_ID_TAKEN,
} from './consts/car.constants';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { UsersService } from '../../users/users.service';
import { CarsRepository } from './cars.repository';
import { CarsService } from './cars.service';
import { CarOwnershipsService } from '../car-ownerships/car-ownerships.service';
import { CarModelImagesService } from '../car-model-images/car-model-images.service';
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
    findPageByOwnerId: jest.Mock;
    findPageByDriverId: jest.Mock;
    findById: jest.Mock;
    findActiveByNfcId: jest.Mock;
    updateOwned: jest.Mock;
    remove: jest.Mock;
    removeOwned: jest.Mock;
    removeDriver: jest.Mock;
    adminUpdate: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  let carOwnershipsService: {
    createForNewCar: jest.Mock;
    removeCarDependents: jest.Mock;
    runInTransaction: jest.Mock;
    hasOwnership: jest.Mock;
  };
  let carModelImagesService: { getImageFor: jest.Mock };
  const session = {};
  const modelImage = '/uploads/car-models/corolla.png';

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
  const query = { limit: 10 };
  const page = { items: [car], nextCursor: null };
  const createCarDto: CreateCarDto = {
    model: car.model,
    brand: car.brand,
    licensePlate: car.licensePlate,
    vehicleCategory: car.vehicleCategory,
    fuelType: car.fuelType,
    lifeTimeKilometers: car.lifeTimeKilometers,
    isActive: true,
    owner: ownerId,
    tankCapacity: car.tankCapacity,
  };

  beforeEach(async () => {
    carsRepository = {
      create: jest.fn(),
      findPageByOwnerId: jest.fn(),
      findPageByDriverId: jest.fn(),
      findById: jest.fn(),
      findActiveByNfcId: jest.fn(),
      updateOwned: jest.fn(),
      remove: jest.fn(),
      removeOwned: jest.fn(),
      removeDriver: jest.fn(),
      adminUpdate: jest.fn(),
    };
    usersService = { exists: jest.fn() };
    carOwnershipsService = {
      createForNewCar: jest.fn(),
      removeCarDependents: jest.fn(),
      runInTransaction: jest.fn((fn: (s: unknown) => unknown) => fn(session)),
      hasOwnership: jest.fn().mockResolvedValue(false),
    };
    carModelImagesService = {
      getImageFor: jest.fn().mockResolvedValue(modelImage),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarsService,
        { provide: CarOwnershipsService, useValue: carOwnershipsService },
        { provide: CarModelImagesService, useValue: carModelImagesService },
        { provide: CarsRepository, useValue: carsRepository },
        { provide: UsersService, useValue: usersService },
      ],
    }).compile();

    service = module.get<CarsService>(CarsService);
  });

  describe('create', () => {
    it("creates a car with its model's image and its ownership in one transaction", async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.create.mockResolvedValue(car);

      await expect(service.create(createCarDto)).resolves.toBe(car);
      expect(carModelImagesService.getImageFor).toHaveBeenCalledWith(
        'Toyota',
        'Camry',
      );
      expect(carsRepository.create).toHaveBeenCalledWith(
        { ...createCarDto, image: modelImage },
        session,
      );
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
      expect(carModelImagesService.getImageFor).not.toHaveBeenCalled();
    });
  });

  describe('findPageByOwnerId', () => {
    it("returns the caller's page without an owner lookup", async () => {
      carsRepository.findPageByOwnerId.mockResolvedValue(page);

      await expect(service.findPageByOwnerId(ownerId, query)).resolves.toBe(
        page,
      );
      expect(carsRepository.findPageByOwnerId).toHaveBeenCalledWith(
        ownerId,
        query,
      );
      expect(usersService.exists).not.toHaveBeenCalled();
    });
  });

  describe('adminFindPageByOwnerId', () => {
    it('returns the owner page when the owner exists', async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.findPageByOwnerId.mockResolvedValue(page);

      await expect(
        service.adminFindPageByOwnerId(ownerId, query),
      ).resolves.toBe(page);
      expect(carsRepository.findPageByOwnerId).toHaveBeenCalledWith(
        ownerId,
        query,
      );
    });

    it('rejects when the owner does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(
        service.adminFindPageByOwnerId(ownerId, query),
      ).rejects.toThrow(new NotFoundException('Owner not found'));
      expect(carsRepository.findPageByOwnerId).not.toHaveBeenCalled();
    });
  });

  it('lists the cars a user drives', async () => {
    carsRepository.findPageByDriverId.mockResolvedValue(page);

    await expect(service.findPageByDriverId(driverId, query)).resolves.toBe(
      page,
    );
    expect(carsRepository.findPageByDriverId).toHaveBeenCalledWith(
      driverId,
      query,
    );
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

    it("updates the car for its main owner, with the new model's image", async () => {
      carsRepository.updateOwned.mockResolvedValue(car);

      await expect(
        service.updateOwned(carId, ownerId, updateCarDto),
      ).resolves.toBe(car);
      // The brand the update leaves unchanged comes from the car.
      expect(carModelImagesService.getImageFor).toHaveBeenCalledWith(
        'Toyota',
        'Corolla',
      );
      expect(carsRepository.updateOwned).toHaveBeenCalledWith(carId, ownerId, {
        model: 'Corolla',
        image: modelImage,
      });
    });

    it('keeps the image when the model does not change', async () => {
      carsRepository.updateOwned.mockResolvedValue(car);

      await service.updateOwned(carId, ownerId, { lifeTimeKilometers: 13000 });

      expect(carModelImagesService.getImageFor).not.toHaveBeenCalled();
      expect(carsRepository.updateOwned).toHaveBeenCalledWith(carId, ownerId, {
        lifeTimeKilometers: 13000,
      });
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

    it('removes the car and its dependents in one transaction', async () => {
      carsRepository.removeOwned.mockResolvedValue(car);

      await expect(service.removeOwned(carId, ownerId)).resolves.toBe(car);
      expect(carsRepository.removeOwned).toHaveBeenCalledWith(
        carId,
        ownerId,
        session,
      );
      expect(carOwnershipsService.removeCarDependents).toHaveBeenCalledWith(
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
      ).rejects.toThrow(
        new NotFoundException('Driver is not assigned to this car'),
      );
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

      await expect(service.adminUpdate(carId, adminUpdateCarDto)).resolves.toBe(
        car,
      );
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

    it('does not look up the car or an image when brand and model stay', async () => {
      carsRepository.adminUpdate.mockResolvedValue(car);

      await service.adminUpdate(carId, adminUpdateCarDto);

      expect(carsRepository.findById).not.toHaveBeenCalled();
      expect(carModelImagesService.getImageFor).not.toHaveBeenCalled();
    });

    it("switches to the new brand's image, keeping the car's model", async () => {
      carsRepository.findById.mockResolvedValue(car);
      carsRepository.adminUpdate.mockResolvedValue(car);

      await service.adminUpdate(carId, { brand: 'Lexus' });

      expect(carModelImagesService.getImageFor).toHaveBeenCalledWith(
        'Lexus',
        'Camry',
      );
      expect(carsRepository.adminUpdate).toHaveBeenCalledWith(carId, {
        brand: 'Lexus',
        image: modelImage,
      });
    });

    it('rejects a brand change for a missing car before any image work', async () => {
      carsRepository.findById.mockResolvedValue(null);

      await expect(
        service.adminUpdate(carId, { brand: 'Lexus' }),
      ).rejects.toThrow(new NotFoundException('Car not found'));
      expect(carModelImagesService.getImageFor).not.toHaveBeenCalled();
    });
  });

  describe('adminRemove', () => {
    it('removes any car and its dependents in one transaction', async () => {
      carsRepository.remove.mockResolvedValue(car);

      await expect(service.adminRemove(carId)).resolves.toBe(car);
      expect(carsRepository.remove).toHaveBeenCalledWith(carId, session);
      expect(carOwnershipsService.removeCarDependents).toHaveBeenCalledWith(
        carId,
        session,
      );
    });

    it('rejects when the car is missing', async () => {
      carsRepository.remove.mockResolvedValue(null);

      await expect(service.adminRemove(carId)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
      expect(carOwnershipsService.removeCarDependents).not.toHaveBeenCalled();
    });
  });

  describe('duplicate unique fields become 409', () => {
    const duplicateOn = (field: string) =>
      Object.assign(new Error('E11000'), {
        code: 11000,
        keyPattern: { [field]: 1 },
      });

    it.each([
      ['licensePlate', LICENSE_PLATE_TAKEN],
      ['nfcId', NFC_ID_TAKEN],
      ['gpsId', GPS_ID_TAKEN],
    ])('on create, naming %s', async (field, message) => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.create.mockRejectedValue(duplicateOn(field));

      await expect(service.create(createCarDto)).rejects.toThrow(
        new ConflictException(message),
      );
    });

    it('on a user update', async () => {
      carsRepository.findById.mockResolvedValue(car);
      carsRepository.updateOwned.mockRejectedValue(duplicateOn('licensePlate'));

      await expect(
        service.updateOwned(carId, ownerId, { licensePlate: 'XYZ1' }),
      ).rejects.toThrow(new ConflictException(LICENSE_PLATE_TAKEN));
    });

    it('on an admin update', async () => {
      carsRepository.adminUpdate.mockRejectedValue(duplicateOn('nfcId'));

      await expect(
        service.adminUpdate(carId, { nfcId: 'tag-1' }),
      ).rejects.toThrow(new ConflictException(NFC_ID_TAKEN));
    });

    it('rethrows other errors unchanged', async () => {
      carsRepository.adminUpdate.mockRejectedValue(new Error('db down'));

      await expect(
        service.adminUpdate(carId, { nfcId: 'tag-1' }),
      ).rejects.toThrow('db down');
    });
  });

  describe('findViewableByNfcId', () => {
    beforeEach(() => {
      carsRepository.findActiveByNfcId.mockResolvedValue(car);
    });

    it('returns the car to a driver of it', async () => {
      await expect(
        service.findViewableByNfcId('tag-1', driverId),
      ).resolves.toBe(car);
      expect(carsRepository.findActiveByNfcId).toHaveBeenCalledWith('tag-1');
    });

    it('hides the car from anyone else', async () => {
      await expect(
        service.findViewableByNfcId('tag-1', strangerId),
      ).rejects.toThrow(new NotFoundException('Car not found'));
    });

    it('rejects an unknown or inactive tag', async () => {
      carsRepository.findActiveByNfcId.mockResolvedValue(null);

      await expect(
        service.findViewableByNfcId('tag-1', ownerId),
      ).rejects.toThrow(new NotFoundException('Car not found'));
    });
  });
});
