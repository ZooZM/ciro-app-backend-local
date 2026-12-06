import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  CarModelImage,
  CarModelImageSchema,
} from './schemas/car-model-image.schema';
import { CarModelImagesRepository } from './car-model-images.repository';
import { CarModelImagesService } from './car-model-images.service';

/** Shared car-model images. No controller; CarsModule uses the service. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: CarModelImage.name, schema: CarModelImageSchema },
    ]),
  ],
  providers: [CarModelImagesService, CarModelImagesRepository],
  exports: [CarModelImagesService],
})
export class CarModelImagesModule {}
