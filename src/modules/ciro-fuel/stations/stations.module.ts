import { Module } from '@nestjs/common';
import { StationsService } from './stations.service';
import { StationsController } from './stations.controller';
import { MongooseModule } from '@nestjs/mongoose';
import { Station, StationSchema } from './schemas/station.schema';
import { StationsRepository } from './stations.repository';
import { CiroFuelCacheService } from '../common/ciro-fuel-cache.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Station.name, schema: StationSchema }]),
  ],
  controllers: [StationsController],
  // CiroFuelCacheService needs REDIS_CLIENT from the global RedisModule.
  providers: [StationsService, StationsRepository, CiroFuelCacheService],
  exports: [StationsService],
})
export class StationsModule {}
