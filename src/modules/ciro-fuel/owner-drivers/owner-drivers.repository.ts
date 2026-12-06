import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import {
  OwnerDrivers,
  OwnerDriversDocument,
} from './schemas/owner-drivers.schema';
import { Car, CarDocument } from '../cars/schemas/car.schema';

@Injectable()
export class OwnerDriversRepository {
  constructor(
    @InjectModel(OwnerDrivers.name)
    private readonly ownerDriversModel: Model<OwnerDriversDocument>,
    @InjectModel(Car.name) private readonly carsModel: Model<CarDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /**
   * Runs `fn` in one MongoDB transaction (needs a replica set). `fn` must write
   * only through `session`; it is retried on transient errors.
   */
  async runInTransaction<T>(
    fn: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await fn(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  async create(
    ownerId: string,
    driverIds: string[],
  ): Promise<OwnerDriversDocument> {
    return this.ownerDriversModel.create({
      owner: new Types.ObjectId(ownerId),
      drivers: driverIds.map((driverId) => new Types.ObjectId(driverId)),
    });
  }

  async findAll(): Promise<OwnerDriversDocument[]> {
    return this.ownerDriversModel.find();
  }

  async findById(id: string): Promise<OwnerDriversDocument | null> {
    return this.ownerDriversModel.findById(id);
  }

  async findByOwnerId(ownerId: string): Promise<OwnerDriversDocument | null> {
    return this.ownerDriversModel.findOne({
      owner: new Types.ObjectId(ownerId),
    });
  }

  /** The lists a user appears in as a driver, i.e. the owners they drive for. */
  async findAllByDriverId(driverId: string): Promise<OwnerDriversDocument[]> {
    return this.ownerDriversModel.find({
      drivers: new Types.ObjectId(driverId),
    });
  }

  async existsByOwnerId(
    ownerId: string,
  ): Promise<{ _id: Types.ObjectId } | null> {
    return this.ownerDriversModel.exists({
      owner: new Types.ObjectId(ownerId),
    });
  }

  /**
   * Adds the driver to the owner's list, creating the owner's document on
   * first use. $addToSet keeps it idempotent, so retries are safe.
   */
  async addDriver(
    ownerId: string,
    driverId: string,
  ): Promise<OwnerDriversDocument> {
    try {
      return await this.upsertDriver(ownerId, driverId);
    } catch (error) {
      // Two concurrent first upserts for one owner: the loser hits the unique
      // owner index. The document exists by now, so one retry updates it.
      if (!isDuplicateKeyError(error)) throw error;
      return this.upsertDriver(ownerId, driverId);
    }
  }

  async removeDriver(
    ownerId: string,
    driverId: string,
    session?: ClientSession,
  ): Promise<OwnerDriversDocument | null> {
    return this.ownerDriversModel.findOneAndUpdate(
      { owner: new Types.ObjectId(ownerId) },
      { $pull: { drivers: new Types.ObjectId(driverId) } },
      { returnDocument: 'after', session },
    );
  }

  /** Takes the drivers off every car the owner owns. */
  async pullDriversFromOwnerCars(
    ownerId: string,
    driverIds: string[],
    session?: ClientSession,
  ): Promise<void> {
    if (driverIds.length === 0) return;

    await this.carsModel.updateMany(
      { owner: new Types.ObjectId(ownerId) },
      {
        $pullAll: {
          drivers: driverIds.map((driverId) => new Types.ObjectId(driverId)),
        },
      },
      { session },
    );
  }

  async delete(
    id: string,
    session?: ClientSession,
  ): Promise<OwnerDriversDocument | null> {
    return this.ownerDriversModel.findByIdAndDelete(id, { session });
  }

  private async upsertDriver(
    ownerId: string,
    driverId: string,
  ): Promise<OwnerDriversDocument> {
    const ownerDrivers = await this.ownerDriversModel.findOneAndUpdate(
      { owner: new Types.ObjectId(ownerId) },
      { $addToSet: { drivers: new Types.ObjectId(driverId) } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );

    if (!ownerDrivers) {
      throw new Error('Owner drivers upsert returned no document');
    }

    return ownerDrivers;
  }
}
