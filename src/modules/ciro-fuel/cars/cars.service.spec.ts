import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CarSchema } from './schemas/car.schema';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { UsersService } from '../../users/users.service';
import { OwnerDriversService } from '../owner-drivers/owner-drivers.service';
import { CarsRepository } from './cars.repository';
import { CarsService } from './cars.service';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { VehicleCategory } from './enum/vehicle-category.enum';
import { OwnershipCategory } from './enum/ownership-category.enum';
import { Car } from './schemas/car.schema';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';

jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (Base: new () => object) => class extends Base {},
}));

describe('CarsService', () => {
  let service: CarsService;
  let carsRepository: {
    create: jest.Mock;
    findAllByOwnerId: jest.Mock;
    findById: jest.Mock;
    findActiveByNfcId: jest.Mock;
    hasOpenSession: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    adminUpdate: jest.Mock;
    findDriving: jest.Mock;
    removeDriver: jest.Mock;
    countDrivenByOwner: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  let ownerDriversService: { removeDriver: jest.Mock };

  const ownerId = '507f1f77bcf86cd799439011';
  const now = new Date('2026-01-01T00:00:00.000Z');
  const car: Car = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439012'),
    model: 'Camry',
    brand: 'Toyota',
    licensePlate: 'ABC1234',
    vehicleCategory: VehicleCategory.SEDAN,
    fuelType: FuelTypes.GASOLINE_91,
    lifeTimeKilometers: 12000,
    image: 'https://example.com/car.jpg',
    isActive: true,
    owner: new Types.ObjectId(ownerId),
    isGpsEnabled: false,
    tankCapacity: 60,
    ownershipCategory: OwnershipCategory.PRIVATE,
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
      findById: jest.fn(),
      findActiveByNfcId: jest.fn(),
      hasOpenSession: jest.fn().mockResolvedValue(false),
      update: jest.fn(),
      remove: jest.fn(),
      adminUpdate: jest.fn(),
      findDriving: jest.fn(),
      removeDriver: jest.fn(),
      countDrivenByOwner: jest.fn(),
    };
    usersService = { exists: jest.fn() };
    ownerDriversService = { removeDriver: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarsService,
        { provide: CarsRepository, useValue: carsRepository },
        { provide: UsersService, useValue: usersService },
        { provide: OwnerDriversService, useValue: ownerDriversService },
      ],
    }).compile();

    service = module.get<CarsService>(CarsService);
  });

  describe('create', () => {
    it('creates a car when its owner exists', async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.create.mockResolvedValue(car);

      await expect(service.create(createCarDto)).resolves.toBe(car);
      expect(usersService.exists).toHaveBeenCalledWith(ownerId);
      expect(carsRepository.create).toHaveBeenCalledWith(createCarDto);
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
      expect(usersService.exists).toHaveBeenCalledWith(ownerId);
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

  describe('findById', () => {
    it('returns the car when found', async () => {
      carsRepository.findById.mockResolvedValue(car);

      await expect(service.findById('car-id')).resolves.toBe(car);
      expect(carsRepository.findById).toHaveBeenCalledWith('car-id');
    });

    it('rejects when the car is missing', async () => {
      carsRepository.findById.mockResolvedValue(null);

      await expect(service.findById('car-id')).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
    });
  });

  describe('update', () => {
    const id = 'car-id';
    const updateCarDto: UpdateCarDto = { model: 'Corolla' };

    it('returns the updated car', async () => {
      carsRepository.update.mockResolvedValue(car);

      await expect(service.update(id, updateCarDto)).resolves.toBe(car);
      expect(carsRepository.update).toHaveBeenCalledWith(id, updateCarDto);
    });

    it('rejects when the car is missing', async () => {
      carsRepository.update.mockResolvedValue(null);

      await expect(service.update(id, updateCarDto)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
    });
  });

  describe('remove', () => {
    const id = 'car-id';

    it('returns the removed car', async () => {
      carsRepository.remove.mockResolvedValue(car);

      await expect(service.remove(id)).resolves.toBe(car);
      expect(carsRepository.remove).toHaveBeenCalledWith(id);
    });

    it('rejects when the car is missing', async () => {
      carsRepository.remove.mockResolvedValue(null);

      await expect(service.remove(id)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
    });
  });

  describe('adminUpdate', () => {
    const id = 'car-id';
    const adminUpdateCarDto: AdminUpdateCarDto = { isGpsEnabled: true };

    it('returns the updated car', async () => {
      carsRepository.adminUpdate.mockResolvedValue(car);

      await expect(service.adminUpdate(id, adminUpdateCarDto)).resolves.toBe(
        car,
      );
      expect(carsRepository.adminUpdate).toHaveBeenCalledWith(
        id,
        adminUpdateCarDto,
      );
    });

    it('rejects when the car is missing', async () => {
      carsRepository.adminUpdate.mockResolvedValue(null);

      await expect(service.adminUpdate(id, adminUpdateCarDto)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
    });
  });

  describe('findActiveByNfcId (B-09, B-10)', () => {
    it('trims and upper-cases the tag id before the lookup', async () => {
      carsRepository.findActiveByNfcId = jest.fn().mockResolvedValue(car);
      await service.findActiveByNfcId('  04a2b3c4  ');
      expect(carsRepository.findActiveByNfcId).toHaveBeenCalledWith('04A2B3C4');
    });

    it('a missing car is 404 FUEL_CAR_NOT_FOUND', async () => {
      carsRepository.findActiveByNfcId = jest.fn().mockResolvedValue(null);
      const err = await service.findActiveByNfcId('X').catch((e) => e);
      expect(err).toBeInstanceOf(NotFoundException);
      expect((err as NotFoundException).getResponse()).toMatchObject({
        error: 'FUEL_CAR_NOT_FOUND',
        message: 'Car not found',
      });
    });
  });

  describe('B-17 ownership category', () => {
    it('is an enum and defaults to private', () => {
      const path = CarSchema.path('ownershipCategory') as unknown as {
        options: { enum: unknown; default: unknown };
      };
      expect(path.options.enum).toEqual(OwnershipCategory);
      expect(path.options.default).toBe(OwnershipCategory.PRIVATE);
    });

    it('the create DTO rejects an unknown category', async () => {
      const dto = plainToInstance(CreateCarDto, {
        ...createCarDto,
        licensePlate: 'ABJ1234',
        ownershipCategory: 'company',
      });
      const errors = await validate(dto);
      expect(errors.map((e) => e.property)).toContain('ownershipCategory');
    });

    it('the create DTO accepts a known category and none', async () => {
      for (const ownershipCategory of [OwnershipCategory.FAMILY, undefined]) {
        const dto = plainToInstance(CreateCarDto, {
          ...createCarDto,
          licensePlate: 'ABJ1234',
          ownershipCategory,
        });
        expect(await validate(dto)).toHaveLength(0);
      }
    });
  });

  describe('B-18 plate and tank', () => {
    const duplicate = Object.assign(new Error('E11000'), {
      code: 11000,
      keyPattern: { plateKey: 1 },
    });

    it('a duplicate plate on create is 409 FUEL_PLATE_TAKEN', async () => {
      usersService.exists.mockResolvedValue(true);
      carsRepository.create.mockRejectedValue(duplicate);

      const err = await service.create(createCarDto).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_PLATE_TAKEN',
      });
    });

    it('a duplicate plate on update is 409 FUEL_PLATE_TAKEN', async () => {
      carsRepository.update.mockRejectedValue(duplicate);

      const err = await service
        .update('car-id', { licensePlate: 'ABJ1234' })
        .catch((e) => e);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_PLATE_TAKEN',
      });
    });

    it('other database errors pass through', async () => {
      usersService.exists.mockResolvedValue(true);
      const boom = new Error('connection lost');
      carsRepository.create.mockRejectedValue(boom);

      await expect(service.create(createCarDto)).rejects.toBe(boom);
    });

    it('a duplicate on another unique field is not a plate error', async () => {
      const other = Object.assign(new Error('E11000'), {
        code: 11000,
        keyPattern: { nfcId: 1 },
      });
      carsRepository.adminUpdate.mockRejectedValue(other);

      await expect(service.adminUpdate('car-id', { nfcId: 'X' })).rejects.toBe(
        other,
      );
    });

    it('tankCapacity below 1 is a validation error', async () => {
      for (const tankCapacity of [0, 0.5, -3]) {
        const dto = plainToInstance(CreateCarDto, {
          ...createCarDto,
          licensePlate: 'ABJ1234',
          tankCapacity,
        });
        const errors = await validate(dto);
        expect(errors.map((e) => e.property)).toContain('tankCapacity');
      }
      const ok = plainToInstance(CreateCarDto, {
        ...createCarDto,
        licensePlate: 'ABJ1234',
        tankCapacity: 1,
      });
      expect(await validate(ok)).toHaveLength(0);
    });

    it('the schema also enforces a tank of at least 1', () => {
      const path = CarSchema.path('tankCapacity') as unknown as {
        options: { min: number };
      };
      expect(path.options.min).toBe(1);
    });
  });

  describe('B-18 delete', () => {
    it('is refused with 409 FUEL_CAR_SESSION_ACTIVE during an open session', async () => {
      carsRepository.hasOpenSession.mockResolvedValue(true);

      const err = await service.remove('car-id').catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_CAR_SESSION_ACTIVE',
      });
      expect(carsRepository.remove).not.toHaveBeenCalled();
    });

    it('only counts sessions not idle past the TTL', async () => {
      carsRepository.remove.mockResolvedValue(car);
      await service.remove('car-id');

      const [, notIdleSince] = carsRepository.hasOpenSession.mock.calls[0] as [
        string,
        Date,
      ];
      expect(notIdleSince.getTime()).toBeLessThan(Date.now());
    });
  });

  describe('B-05 driving', () => {
    it("asks the repository for the user's cars", async () => {
      carsRepository.findDriving.mockResolvedValue([car]);
      await expect(service.findDriving(ownerId)).resolves.toEqual([car]);
      expect(carsRepository.findDriving).toHaveBeenCalledWith(ownerId);
    });
  });

  describe('B-07 removeDriver', () => {
    const driverId = '507f191e810c19729de860ea';
    const withDriver = { ...car, drivers: [new Types.ObjectId(driverId)] };

    it('404s when the user is not a driver of the car', async () => {
      carsRepository.findById.mockResolvedValue({ ...car, drivers: [] });
      await expect(service.removeDriver('car-id', driverId)).rejects.toThrow(
        NotFoundException,
      );
      expect(carsRepository.removeDriver).not.toHaveBeenCalled();
    });

    it('removes the owner link too when no other car of the owner is driven', async () => {
      carsRepository.findById.mockResolvedValue(withDriver);
      carsRepository.removeDriver.mockResolvedValue({ ...car, drivers: [] });
      carsRepository.countDrivenByOwner.mockResolvedValue(0);

      await service.removeDriver('car-id', driverId);

      expect(carsRepository.removeDriver).toHaveBeenCalledWith(
        'car-id',
        driverId,
      );
      expect(ownerDriversService.removeDriver).toHaveBeenCalledWith(
        ownerId,
        driverId,
      );
    });

    it('keeps the owner link while the driver drives another car', async () => {
      carsRepository.findById.mockResolvedValue(withDriver);
      carsRepository.removeDriver.mockResolvedValue({ ...car, drivers: [] });
      carsRepository.countDrivenByOwner.mockResolvedValue(1);

      await service.removeDriver('car-id', driverId);

      expect(ownerDriversService.removeDriver).not.toHaveBeenCalled();
    });

    it('ignores a missing owner-drivers list', async () => {
      carsRepository.findById.mockResolvedValue(withDriver);
      carsRepository.removeDriver.mockResolvedValue({ ...car, drivers: [] });
      carsRepository.countDrivenByOwner.mockResolvedValue(0);
      ownerDriversService.removeDriver.mockRejectedValue(
        new NotFoundException('none'),
      );
      await expect(
        service.removeDriver('car-id', driverId),
      ).resolves.toBeDefined();
    });
  });
});
