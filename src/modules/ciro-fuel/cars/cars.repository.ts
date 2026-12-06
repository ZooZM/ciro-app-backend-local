import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Car, CarDocument, CarLean } from './schemas/car.schema';
import { ClientSession, Model, Types } from 'mongoose';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { CursorQuery, Page, paginate } from '../common/pagination';

/** `image` is the model's shared image, resolved by CarsService. */
type WithImage<T> = T & { image?: string };

/**
 * Writes can throw a MongoDB duplicate-key error (unique `licensePlate`,
 * `nfcId`, `gpsId`); CarsService turns it into a 409.
 */
@Injectable()
export class CarsRepository {
  constructor(
    @InjectModel(Car.name) private readonly carsModel: Model<CarDocument>,
  ) {}

  async create(
    createCarDto: CreateCarDto & { image: string },
    session?: ClientSession,
  ): Promise<Car> {
    const owner = new Types.ObjectId(createCarDto.owner);

    const [car] = await this.carsModel.create([{ ...createCarDto, owner }], {
      session,
    });
    return car;
  }

  /** Matches on owner too, so a concurrent transfer cannot be overwritten. */
  async updateOwned(
    id: string,
    ownerId: string,
    updateCarDto: WithImage<UpdateCarDto>,
  ): Promise<Car | null> {
    return this.carsModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), owner: new Types.ObjectId(ownerId) },
      updateCarDto,
      { runValidators: true, returnDocument: 'after' },
    );
  }

  async findById(id: string): Promise<CarLean | null> {
    return this.carsModel.findById(id).lean().exec();
  }

  async findActiveByNfcId(nfcId: string): Promise<CarLean | null> {
    return this.carsModel.findOne({ nfcId, isActive: true }).lean().exec();
  }

  /** Index: `{ owner: 1, createdAt: -1, _id: -1 }`. */
  findPageByOwnerId(
    ownerId: string,
    query: CursorQuery,
  ): Promise<Page<CarLean>> {
    return paginate<CarDocument, CarLean>(
      this.carsModel,
      { owner: new Types.ObjectId(ownerId) },
      query,
    );
  }

  /** Index: `{ drivers: 1, createdAt: -1, _id: -1 }` (multikey). */
  findPageByDriverId(
    driverId: string,
    query: CursorQuery,
  ): Promise<Page<CarLean>> {
    return paginate<CarDocument, CarLean>(
      this.carsModel,
      { drivers: new Types.ObjectId(driverId) },
      query,
    );
  }

  async removeDriver(
    id: string,
    ownerId: string,
    driverId: string,
  ): Promise<Car | null> {
    return this.carsModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), owner: new Types.ObjectId(ownerId) },
      { $pull: { drivers: new Types.ObjectId(driverId) } },
      { returnDocument: 'after' },
    );
  }

  async remove(id: string, session?: ClientSession): Promise<Car | null> {
    return this.carsModel.findByIdAndDelete(id, { session });
  }

  async removeOwned(
    id: string,
    ownerId: string,
    session?: ClientSession,
  ): Promise<Car | null> {
    return this.carsModel.findOneAndDelete(
      { _id: new Types.ObjectId(id), owner: new Types.ObjectId(ownerId) },
      { session },
    );
  }

  // ----------------admin----------------

  async adminUpdate(
    id: string,
    adminUpdateCarDto: WithImage<AdminUpdateCarDto>,
  ): Promise<Car | null> {
    return this.carsModel.findByIdAndUpdate(id, adminUpdateCarDto, {
      runValidators: true,
      returnDocument: 'after',
    });
  }
}
