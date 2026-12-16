import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  FUEL_PRICES_NOT_FOUND,
  FUEL_PRICES_UNAVAILABLE,
  FuelPricesService,
} from './fuel-prices.service';
import { FuelPricesRepository } from './fuel-prices.repository';
import { UpdateFuelPricesDto } from './dto/update-fuel-prices.dto';
import { FuelPrices } from './schemas/fuel-prices.schema';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';

describe('FuelPricesService', () => {
  let service: FuelPricesService;
  let fuelPricesRepository: {
    getCurrent: jest.Mock;
    update: jest.Mock;
  };
  let cache: { getOrLoad: jest.Mock; invalidate: jest.Mock };

  const fuelPrices: FuelPrices = {
    _id: 'fuel_prices',
    gasoline_91: 1.1,
    gasoline_95: 1.2,
    gasoline_98: 1.3,
    diesel: 1.4,
    kerosene: 1.5,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  const updateData: UpdateFuelPricesDto = {
    gasoline_91: 2.1,
    gasoline_95: 2.2,
    gasoline_98: 2.3,
    diesel: 2.4,
    kerosene: 2.5,
  };

  beforeEach(async () => {
    fuelPricesRepository = {
      getCurrent: jest.fn(),
      update: jest.fn(),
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
        FuelPricesService,
        { provide: FuelPricesRepository, useValue: fuelPricesRepository },
        { provide: CiroFuelCacheService, useValue: cache },
      ],
    }).compile();

    service = module.get<FuelPricesService>(FuelPricesService);
  });

  describe('getCurrent', () => {
    it('reads the fuel prices through the cache', async () => {
      fuelPricesRepository.getCurrent.mockResolvedValue(fuelPrices);

      await expect(service.getCurrent()).resolves.toBe(fuelPrices);
      expect(cache.getOrLoad).toHaveBeenCalledWith(
        'fuel-prices',
        'current',
        3600,
        expect.any(Function),
      );
      expect(fuelPricesRepository.getCurrent).toHaveBeenCalledTimes(1);
    });

    it('throws 503 when fuel prices do not exist', async () => {
      fuelPricesRepository.getCurrent.mockResolvedValue(null);

      await expect(service.getCurrent()).rejects.toThrow(
        new ServiceUnavailableException(FUEL_PRICES_UNAVAILABLE),
      );
    });
  });

  describe('getCurrentUncached', () => {
    it('reads the database without the cache', async () => {
      fuelPricesRepository.getCurrent.mockResolvedValue(fuelPrices);

      await expect(service.getCurrentUncached()).resolves.toBe(fuelPrices);
      expect(cache.getOrLoad).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('writes, then invalidates the cache', async () => {
      fuelPricesRepository.update.mockResolvedValue(fuelPrices);

      await expect(service.update(updateData)).resolves.toBe(fuelPrices);
      expect(fuelPricesRepository.update).toHaveBeenCalledWith(updateData);
      expect(cache.invalidate).toHaveBeenCalledWith('fuel-prices');
      expect(
        fuelPricesRepository.update.mock.invocationCallOrder[0],
      ).toBeLessThan(cache.invalidate.mock.invocationCallOrder[0]);
    });

    it('throws 404 and does not invalidate when the document is missing', async () => {
      fuelPricesRepository.update.mockResolvedValue(null);

      await expect(service.update(updateData)).rejects.toThrow(
        new NotFoundException(FUEL_PRICES_NOT_FOUND),
      );
      expect(cache.invalidate).not.toHaveBeenCalled();
    });

    it('does not invalidate when the write fails', async () => {
      fuelPricesRepository.update.mockRejectedValue(new Error('db down'));

      await expect(service.update(updateData)).rejects.toThrow('db down');
      expect(cache.invalidate).not.toHaveBeenCalled();
    });
  });
});
