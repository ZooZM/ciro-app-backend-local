import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';
import { FuelPricesRepository } from './fuel-prices.repository';
import { FuelPrices } from './schemas/fuel-prices.schema';
import { UpdateFuelPricesDto } from './dto/update-fuel-prices.dto';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';

const FUEL_PRICES_CACHE = 'fuel-prices';
const FUEL_PRICES_CACHE_KEY = 'current';
const FUEL_PRICES_CACHE_TTL_SECONDS = 60 * 60;

export const FUEL_PRICES_UNAVAILABLE = 'Fuel prices are unavailable';
export const FUEL_PRICES_NOT_FOUND = 'Fuel prices not found';

@Injectable()
export class FuelPricesService {
  constructor(
    private readonly fuelPricesRepository: FuelPricesRepository,
    private readonly cache: CiroFuelCacheService,
  ) {}

  /** Cached for display. Payment decisions use `getCurrentUncached`. */
  async getCurrent(): Promise<FuelPrices> {
    const fuelPrices = await this.cache.getOrLoad(
      FUEL_PRICES_CACHE,
      FUEL_PRICES_CACHE_KEY,
      FUEL_PRICES_CACHE_TTL_SECONDS,
      () => this.fuelPricesRepository.getCurrent(),
    );
    return this.assertAvailable(fuelPrices);
  }

  /**
   * Straight from the database. Payment completion prices the fueling with
   * this, so a lost cache invalidation can never change what a driver pays.
   */
  async getCurrentUncached(): Promise<FuelPrices> {
    return this.assertAvailable(await this.fuelPricesRepository.getCurrent());
  }

  /** Invalidates the cache only after the database write succeeded. */
  async update(updateData: UpdateFuelPricesDto): Promise<FuelPrices> {
    const fuelPrices = await this.fuelPricesRepository.update(updateData);
    if (!fuelPrices) {
      // The seeded document is missing; nothing was written.
      throw new NotFoundException(FUEL_PRICES_NOT_FOUND);
    }
    await this.cache.invalidate(FUEL_PRICES_CACHE);
    return fuelPrices;
  }

  /**
   * The document is seeded at boot, so a missing one is a server-side
   * problem: 503, not a 500 from a plain Error.
   */
  private assertAvailable(fuelPrices: FuelPrices | null): FuelPrices {
    if (!fuelPrices) {
      throw fuelException(
        ServiceUnavailableException,
        FuelErrorCode.PRICES_UNAVAILABLE,
        FUEL_PRICES_UNAVAILABLE,
      );
    }
    return fuelPrices;
  }
}
