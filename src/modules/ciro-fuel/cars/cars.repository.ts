import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Car, CarDocument, CarLean } from './schemas/car.schema';
import { Model, Types } from 'mongoose';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import {
  PaymentVerification,
  PaymentVerificationDocument,
} from '../payment-verifications/schemas/payment-verification.schema';
import { ACTIVE_PAYMENT_VERIFICATION_STATUSES } from '../payment-verifications/consts/payment-verification.constants';
import { toPlateKey } from './utils/plate-key';

@Injectable()
export class CarsRepository {
  constructor(
    @InjectModel(Car.name) private readonly carsModel: Model<CarDocument>,
    @InjectModel(PaymentVerification.name)
    private readonly verificationsModel: Model<PaymentVerificationDocument>,
  ) {}

  async create(createCarDto: CreateCarDto): Promise<Car> {
    const owner = new Types.ObjectId(createCarDto.owner);

    return await this.carsModel.create({
      ...createCarDto,
      owner,
      plateKey: toPlateKey(createCarDto.licensePlate),
    });
  }

  async update(id: string, updateCarDto: UpdateCarDto): Promise<Car | null> {
    return this.carsModel.findOneAndUpdate(
      { _id: id, deletedAt: null },
      this.withPlateKey(updateCarDto),
      { runValidators: true, returnDocument: 'after' },
    );
  }

  async findById(id: string): Promise<CarLean | null> {
    return this.carsModel.findById(id).lean().exec();
  }

  async findActiveByNfcId(nfcId: string): Promise<CarLean | null> {
    return this.carsModel
      .findOne({ nfcId, isActive: true, deletedAt: null })
      .lean()
      .exec();
  }

  /** B-05: active cars the user drives, with the owner's name and photo. */
  async findDriving(userId: string): Promise<CarLean[]> {
    return this.carsModel
      .find({
        drivers: new Types.ObjectId(userId),
        isActive: true,
        deletedAt: null,
      })
      .populate('owner', 'name avatarUrl username')
      .lean()
      .exec();
  }

  /** B-07: takes [driverId] out of the car's drivers. */
  async removeDriver(carId: string, driverId: string): Promise<Car | null> {
    return this.carsModel.findOneAndUpdate(
      { _id: carId, deletedAt: null },
      { $pull: { drivers: new Types.ObjectId(driverId) } },
      { returnDocument: 'after' },
    );
  }

  /** How many of the owner's other cars the driver still drives. */
  async countDrivenByOwner(
    ownerId: string,
    driverId: string,
    exceptCarId: string,
  ): Promise<number> {
    return this.carsModel.countDocuments({
      owner: new Types.ObjectId(ownerId),
      drivers: new Types.ObjectId(driverId),
      _id: { $ne: new Types.ObjectId(exceptCarId) },
      deletedAt: null,
    });
  }

  async findAllByOwnerId(id: string): Promise<CarLean[]> {
    return this.carsModel.find({ owner: id, deletedAt: null }).lean().exec();
  }

  async exists(id: string): Promise<{ _id: Types.ObjectId } | null> {
    return this.carsModel.exists({ _id: id });
  }

  /** True when a session on the car is open and not idle past the TTL. */
  async hasOpenSession(id: string, notIdleSince: Date): Promise<boolean> {
    const open = await this.verificationsModel.exists({
      car: new Types.ObjectId(id),
      status: { $in: ACTIVE_PAYMENT_VERIFICATION_STATUSES },
      updatedAt: { $gte: notIdleSince },
    });
    return !!open;
  }

  /** Soft delete: hidden from lists, plate released, history kept. */
  async remove(id: string): Promise<Car | null> {
    return this.carsModel.findOneAndUpdate(
      { _id: id, deletedAt: null },
      {
        $set: { deletedAt: new Date(), isActive: false },
        $unset: { plateKey: 1 },
      },
      { returnDocument: 'after' },
    );
  }

  /** Startup: fills `plateKey` on cars saved before B-18. Returns how many. */
  async backfillPlateKeys(): Promise<number> {
    const cars = await this.carsModel
      .find({ plateKey: { $exists: false }, deletedAt: null })
      .select('licensePlate')
      .lean()
      .exec();
    let filled = 0;
    for (const car of cars) {
      try {
        await this.carsModel.updateOne(
          { _id: car._id },
          { $set: { plateKey: toPlateKey(car.licensePlate) } },
        );
        filled++;
      } catch (error) {
        // Two old cars that fold to one plate: the first keeps the key.
        console.warn(`plateKey backfill skipped car ${String(car._id)}`, error);
      }
    }
    return filled;
  }

  /** The old unique index on `licensePlate` blocks plate reuse after delete. */
  async dropLegacyPlateIndex(): Promise<void> {
    try {
      await this.carsModel.collection.dropIndex('licensePlate_1');
    } catch {
      // Not present: nothing to do.
    }
  }

  // ----------------admin----------------

  async adminUpdate(
    id: string,
    adminUpdateCarDto: AdminUpdateCarDto,
  ): Promise<Car | null> {
    return this.carsModel.findOneAndUpdate(
      { _id: id, deletedAt: null },
      this.withPlateKey(adminUpdateCarDto),
      { runValidators: true, returnDocument: 'after' },
    );
  }

  private withPlateKey<T extends { licensePlate?: string }>(
    dto: T,
  ): T & { plateKey?: string } {
    return typeof dto.licensePlate === 'string'
      ? { ...dto, plateKey: toPlateKey(dto.licensePlate) }
      : dto;
  }
}
