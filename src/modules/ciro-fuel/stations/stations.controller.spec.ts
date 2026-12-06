import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { StationsController } from './stations.controller';
import { StationsService } from './stations.service';
import { Types } from 'mongoose';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { StationMapper } from './mapper/station.mapper';
import { CreateStationDto } from './dto/create-station.dto';

describe('StationsController', () => {
  let controller: StationsController;
  const stationsService = {
    create: jest.fn(),
    findAll: jest.fn(),
    findById: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  };
  const station = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439011'),
    name: 'Central',
    location: { type: 'Point' as const, coordinates: [-73.9857, 40.7484] },
    fuelTypes: [FuelTypes.GASOLINE_91],
    address: '1 Main St',
    isActive: true,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const createStationDto: CreateStationDto = {
    name: station.name,
    lat: station.location.coordinates[1],
    lng: station.location.coordinates[0],
    fuelTypes: station.fuelTypes,
    address: station.address,
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [StationsController],
      providers: [
        { provide: StationsService, useValue: stationsService },
        // AdminKeyGuard on the write routes is instantiated with the module.
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    controller = module.get<StationsController>(StationsController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('maps created stations to response DTOs', async () => {
    stationsService.create.mockResolvedValue(station);

    await expect(controller.create(createStationDto)).resolves.toEqual(
      StationMapper.toResponseDto(station),
    );
    expect(stationsService.create).toHaveBeenCalledWith(createStationDto);
  });

  it('maps station lists to response DTOs', async () => {
    stationsService.findAll.mockResolvedValue([station]);

    await expect(controller.findAll()).resolves.toEqual([
      StationMapper.toResponseDto(station),
    ]);
  });
});
