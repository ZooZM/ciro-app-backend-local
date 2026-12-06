import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import {
  NO_STATION_NEARBY,
  STATION_ALREADY_EXISTS,
  STATION_NOT_FOUND,
  STATION_TOO_CLOSE,
  StationsService,
} from './stations.service';
import { StationsRepository } from './stations.repository';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';
import { CreateStationDto } from './dto/create-station.dto';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';

describe('StationsService', () => {
  let service: StationsService;
  let stationsRepository: {
    existsNear: jest.Mock;
    create: jest.Mock;
    findPage: jest.Mock;
    findLeanById: jest.Mock;
    findNearestActive: jest.Mock;
    update: jest.Mock;
    deactivate: jest.Mock;
  };
  let cache: { getOrLoad: jest.Mock; invalidate: jest.Mock };

  const id = '507f1f77bcf86cd799439011';
  const station = { _id: new Types.ObjectId(id), name: 'Central' };
  const createDto: CreateStationDto = {
    name: 'Central',
    address: '1 Main St',
    lat: 24.7,
    lng: 46.7,
    fuelTypes: [FuelTypes.GASOLINE_91],
  };
  const duplicateKeyError = Object.assign(new Error('E11000'), {
    code: 11000,
  });

  beforeEach(async () => {
    stationsRepository = {
      existsNear: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(station),
      findPage: jest.fn(),
      findLeanById: jest.fn().mockResolvedValue(station),
      findNearestActive: jest.fn().mockResolvedValue(station),
      update: jest.fn().mockResolvedValue(station),
      deactivate: jest.fn().mockResolvedValue(station),
    };
    // A pass-through cache: always a miss, so the loader runs.
    cache = {
      getOrLoad: jest.fn(
        (_ns: string, _key: string, _ttl: number, load: () => unknown) =>
          load(),
      ),
      invalidate: jest.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StationsService,
        { provide: StationsRepository, useValue: stationsRepository },
        { provide: CiroFuelCacheService, useValue: cache },
      ],
    }).compile();

    service = module.get<StationsService>(StationsService);
  });

  describe('create', () => {
    it('creates the station at [lng, lat], then invalidates', async () => {
      await expect(service.create(createDto)).resolves.toBe(station);
      expect(stationsRepository.create).toHaveBeenCalledWith({
        name: 'Central',
        address: '1 Main St',
        fuelTypes: [FuelTypes.GASOLINE_91],
        location: { type: 'Point', coordinates: [46.7, 24.7] },
      });
      expect(cache.invalidate).toHaveBeenCalledWith('stations');
      expect(
        stationsRepository.create.mock.invocationCallOrder[0],
      ).toBeLessThan(cache.invalidate.mock.invocationCallOrder[0]);
    });

    it('rejects a station within 10 meters of another', async () => {
      stationsRepository.existsNear.mockResolvedValue({ _id: station._id });

      await expect(service.create(createDto)).rejects.toThrow(
        new ConflictException(STATION_TOO_CLOSE),
      );
      expect(stationsRepository.create).not.toHaveBeenCalled();
    });

    it('turns a duplicate name and address into 409', async () => {
      stationsRepository.create.mockRejectedValue(duplicateKeyError);

      await expect(service.create(createDto)).rejects.toThrow(
        new ConflictException(STATION_ALREADY_EXISTS),
      );
      expect(cache.invalidate).not.toHaveBeenCalled();
    });
  });

  describe('cached reads', () => {
    it('reads a station through the cache, keyed by id', async () => {
      await expect(service.findById(id)).resolves.toBe(station);
      expect(cache.getOrLoad).toHaveBeenCalledWith(
        'stations',
        `id:${id}`,
        600,
        expect.any(Function),
      );
      expect(stationsRepository.findLeanById).toHaveBeenCalledWith(id);
    });

    it('throws 404 for a missing station', async () => {
      stationsRepository.findLeanById.mockResolvedValue(null);

      await expect(service.findById(id)).rejects.toThrow(
        new NotFoundException(STATION_NOT_FOUND),
      );
    });

    it('keys list pages by scope, limit and cursor', async () => {
      const page = { items: [station], nextCursor: null };
      stationsRepository.findPage.mockResolvedValue(page);
      const query = { limit: 5, cursor: 'abc' };

      await expect(service.findPage(query, true)).resolves.toBe(page);
      expect(cache.getOrLoad).toHaveBeenCalledWith(
        'stations',
        'page:all:5:abc',
        600,
        expect.any(Function),
      );
      expect(stationsRepository.findPage).toHaveBeenCalledWith(query, true);
    });

    it('uses distinct keys for the active list and its defaults', async () => {
      stationsRepository.findPage.mockResolvedValue({
        items: [],
        nextCursor: null,
      });

      await service.findPage({});
      expect(cache.getOrLoad).toHaveBeenCalledWith(
        'stations',
        'page:active:default:first',
        600,
        expect.any(Function),
      );
    });
  });

  it('reads a station without the cache for payment decisions', async () => {
    await expect(service.findByIdUncached(id)).resolves.toBe(station);
    expect(cache.getOrLoad).not.toHaveBeenCalled();
  });

  describe('findNearbyStation', () => {
    it('returns the nearest active station within 10 meters', async () => {
      await expect(service.findNearbyStation(46.7, 24.7)).resolves.toBe(
        station,
      );
      expect(stationsRepository.findNearestActive).toHaveBeenCalledWith(
        46.7,
        24.7,
        10,
      );
    });

    it('throws 404 when no active station is near', async () => {
      stationsRepository.findNearestActive.mockResolvedValue(null);

      await expect(service.findNearbyStation(46.7, 24.7)).rejects.toThrow(
        new NotFoundException(NO_STATION_NEARBY),
      );
    });
  });

  describe('update', () => {
    it('sets only the given fields, then invalidates', async () => {
      await expect(service.update(id, { name: 'North' })).resolves.toBe(
        station,
      );
      expect(stationsRepository.update).toHaveBeenCalledWith(id, {
        name: 'North',
      });
      expect(stationsRepository.existsNear).not.toHaveBeenCalled();
      expect(cache.invalidate).toHaveBeenCalledWith('stations');
    });

    it('moves the station, checking distance to the others only', async () => {
      await service.update(id, { lat: 24.8, lng: 46.8 });

      expect(stationsRepository.existsNear).toHaveBeenCalledWith(
        46.8,
        24.8,
        expect.any(Number),
        id,
      );
      expect(stationsRepository.update).toHaveBeenCalledWith(id, {
        location: { type: 'Point', coordinates: [46.8, 24.8] },
      });
    });

    it('throws 404 for a missing station and does not invalidate', async () => {
      stationsRepository.update.mockResolvedValue(null);

      await expect(service.update(id, { name: 'North' })).rejects.toThrow(
        new NotFoundException(STATION_NOT_FOUND),
      );
      expect(cache.invalidate).not.toHaveBeenCalled();
    });

    it('turns a duplicate name and address into 409', async () => {
      stationsRepository.update.mockRejectedValue(duplicateKeyError);

      await expect(service.update(id, { name: 'North' })).rejects.toThrow(
        new ConflictException(STATION_ALREADY_EXISTS),
      );
    });
  });

  describe('remove', () => {
    it('deactivates instead of deleting, then invalidates', async () => {
      await expect(service.remove(id)).resolves.toBe(station);
      expect(stationsRepository.deactivate).toHaveBeenCalledWith(id);
      expect(cache.invalidate).toHaveBeenCalledWith('stations');
    });

    it('throws 404 for a missing station', async () => {
      stationsRepository.deactivate.mockResolvedValue(null);

      await expect(service.remove(id)).rejects.toThrow(
        new NotFoundException(STATION_NOT_FOUND),
      );
      expect(cache.invalidate).not.toHaveBeenCalled();
    });

    it('does not invalidate when the write fails', async () => {
      stationsRepository.deactivate.mockRejectedValue(new Error('db down'));

      await expect(service.remove(id)).rejects.toThrow('db down');
      expect(cache.invalidate).not.toHaveBeenCalled();
    });
  });
});
