jest.mock('@nestjs/mapped-types', () => ({
  PartialType: (Base: new () => object) => class extends Base {},
  OmitType: (Base: new () => object) => class extends Base {},
}));

import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CarsController } from './cars.controller';
import { CarsService } from './cars.service';
import { CreateCarDto } from './dto/create-car.dto';
import { CreateMyCarDto } from './dto/create-my-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { VehicleCategory } from './enum/vehicle-category.enum';
import { Car } from './schemas/car.schema';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { CarMapper } from './mapper/car.mapper';

describe('CarsController', () => {
  let controller: CarsController;
  let carsService: {
    create: jest.Mock;
    findAllByOwnerId: jest.Mock;
    findAllByDriverId: jest.Mock;
    findViewable: jest.Mock;
    updateOwned: jest.Mock;
    removeOwned: jest.Mock;
    removeDriver: jest.Mock;
    adminUpdate: jest.Mock;
    adminRemove: jest.Mock;
  };

  const ownerId = '507f1f77bcf86cd799439011';
  const req = { user: { userId: ownerId } };
  const carId = new Types.ObjectId('507f1f77bcf86cd799439012');
  const now = new Date('2026-01-01T00:00:00.000Z');
  const car: Car = {
    _id: carId,
    model: 'Camry',
    brand: 'Toyota',
    licensePlate: 'ABC1234',
    vehicleCategory: VehicleCategory.SEDAN,
    fuelType: FuelTypes.GASOLINE_91,
    lifeTimeKilometers: 12000,
    tankCapacity: 60,
    image: 'https://example.com/car.jpg',
    isActive: true,
    owner: new Types.ObjectId(ownerId),
    drivers: [],
    isGpsEnabled: false,
    createdAt: now,
    updatedAt: now,
  };
  const createMyCarDto: CreateMyCarDto = {
    model: car.model,
    brand: car.brand,
    licensePlate: car.licensePlate,
    vehicleCategory: car.vehicleCategory,
    fuelType: car.fuelType,
    lifeTimeKilometers: car.lifeTimeKilometers,
    image: car.image,
    isActive: true,
    tankCapacity: car.tankCapacity,
  };
  const createCarDto: CreateCarDto = { ...createMyCarDto, owner: ownerId };

  beforeEach(async () => {
    carsService = {
      create: jest.fn(),
      findAllByOwnerId: jest.fn(),
      findAllByDriverId: jest.fn(),
      findViewable: jest.fn(),
      updateOwned: jest.fn(),
      removeOwned: jest.fn(),
      removeDriver: jest.fn(),
      adminUpdate: jest.fn(),
      adminRemove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CarsController],
      providers: [
        { provide: CarsService, useValue: carsService },
        // AdminKeyGuard on the admin routes is instantiated with the module.
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    controller = module.get<CarsController>(CarsController);
  });

  it('creates a car owned by the caller', async () => {
    carsService.create.mockResolvedValue(car);

    await expect(controller.create(req, createMyCarDto)).resolves.toEqual(
      CarMapper.toResponseDto(car),
    );
    expect(carsService.create).toHaveBeenCalledWith(createCarDto);
  });

  it("lists the caller's cars", async () => {
    carsService.findAllByOwnerId.mockResolvedValue([car]);

    await expect(controller.findMine(req)).resolves.toEqual([
      CarMapper.toResponseDto(car),
    ]);
    expect(carsService.findAllByOwnerId).toHaveBeenCalledWith(ownerId);
  });

  it('lists the cars the caller drives', async () => {
    carsService.findAllByDriverId.mockResolvedValue([car]);

    await expect(controller.findDriving(req)).resolves.toEqual([
      CarMapper.toResponseDto(car),
    ]);
    expect(carsService.findAllByDriverId).toHaveBeenCalledWith(ownerId);
  });

  it('gets a car the caller can view', async () => {
    carsService.findViewable.mockResolvedValue(car);

    await expect(controller.findById(req, 'car-id')).resolves.toEqual(
      CarMapper.toResponseDto(car),
    );
    expect(carsService.findViewable).toHaveBeenCalledWith('car-id', ownerId);
  });

  it("updates the caller's car", async () => {
    const updateCarDto: UpdateCarDto = { model: 'Corolla' };
    carsService.updateOwned.mockResolvedValue(car);

    await expect(
      controller.update(req, 'car-id', updateCarDto),
    ).resolves.toEqual(CarMapper.toResponseDto(car));
    expect(carsService.updateOwned).toHaveBeenCalledWith(
      'car-id',
      ownerId,
      updateCarDto,
    );
  });

  it("removes a driver from the caller's car", async () => {
    carsService.removeDriver.mockResolvedValue(car);

    await expect(
      controller.removeDriver(req, 'car-id', 'driver-id'),
    ).resolves.toEqual(CarMapper.toResponseDto(car));
    expect(carsService.removeDriver).toHaveBeenCalledWith(
      'car-id',
      ownerId,
      'driver-id',
    );
  });

  it("removes the caller's car", async () => {
    carsService.removeOwned.mockResolvedValue(car);

    await expect(controller.remove(req, 'car-id')).resolves.toEqual(
      CarMapper.toResponseDto(car),
    );
    expect(carsService.removeOwned).toHaveBeenCalledWith('car-id', ownerId);
  });

  it('admin-creates a car for any owner', async () => {
    carsService.create.mockResolvedValue(car);

    await expect(controller.adminCreate(createCarDto)).resolves.toEqual(
      CarMapper.toResponseDto(car),
    );
    expect(carsService.create).toHaveBeenCalledWith(createCarDto);
  });

  it('admin-lists cars by owner', async () => {
    carsService.findAllByOwnerId.mockResolvedValue([car]);

    await expect(controller.adminFindAllByOwnerId(ownerId)).resolves.toEqual([
      CarMapper.toResponseDto(car),
    ]);
    expect(carsService.findAllByOwnerId).toHaveBeenCalledWith(ownerId);
  });

  it('admin-updates a car', async () => {
    const adminUpdateCarDto: AdminUpdateCarDto = { isGpsEnabled: true };
    carsService.adminUpdate.mockResolvedValue(car);

    await expect(
      controller.adminUpdate('car-id', adminUpdateCarDto),
    ).resolves.toEqual(CarMapper.toResponseDto(car));
    expect(carsService.adminUpdate).toHaveBeenCalledWith(
      'car-id',
      adminUpdateCarDto,
    );
  });

  it('admin-removes a car', async () => {
    carsService.adminRemove.mockResolvedValue(car);

    await expect(controller.adminRemove('car-id')).resolves.toEqual(
      CarMapper.toResponseDto(car),
    );
    expect(carsService.adminRemove).toHaveBeenCalledWith('car-id');
  });
});
