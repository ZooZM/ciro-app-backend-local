import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../../users/users.module';
import { OwnerDriversController } from './owner-drivers.controller';
import { OwnerDriversRepository } from './owner-drivers.repository';
import { OwnerDriversService } from './owner-drivers.service';
import {
  OwnerDrivers,
  OwnerDriversSchema,
} from './schemas/owner-drivers.schema';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: OwnerDrivers.name, schema: OwnerDriversSchema },
    ]),
  ],
  controllers: [OwnerDriversController],
  providers: [OwnerDriversService, OwnerDriversRepository],
  exports: [OwnerDriversService],
})
export class OwnerDriversModule {}
