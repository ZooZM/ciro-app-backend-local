import { Module } from '@nestjs/common';
import { FuelPricesService } from './fuel-prices.service';
import { FuelPricesController } from './fuel-prices.controller';
import { FuelPrices, FuelPricesSchema } from './schemas/fuel-prices.schema';
import { MongooseModule } from '@nestjs/mongoose';
import { FuelPricesRepository } from './fuel-prices.repository';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: FuelPrices.name, schema: FuelPricesSchema },
    ]),
  ],
  controllers: [FuelPricesController],
  // CiroFuelCacheService needs REDIS_CLIENT from the global RedisModule.
  providers: [FuelPricesService, FuelPricesRepository, CiroFuelCacheService],
  exports: [FuelPricesService],
})
export class FuelPricesModule {}
