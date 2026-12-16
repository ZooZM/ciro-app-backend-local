import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import {
  OwnerDrivers,
  OwnerDriversDocument,
  OwnerDriversLean,
} from './schemas/owner-drivers.schema';
import { Car, CarDocument } from '../cars/schemas/car.schema';
import { runInTransaction } from '../common/run-in-transaction';
import { CursorQuery, Page, paginate } from '../common/pagination';

@Injectable()
export class OwnerDriversRepository {
  constructor(
    @InjectModel(OwnerDrivers.name)
    private readonly ownerDriversModel: Model<OwnerDriversDocument>,
    @InjectModel(Car.name) private readonly carsModel: Model<CarDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  /** See `common/run-in-transaction.ts`: `fn` writes only through `session`. */
  runInTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    return runInTransaction(this.connection, fn);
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

  /** Admin list, newest first; a scan bounded by the page limit. */
  findPage(query: CursorQuery): Promise<Page<OwnerDriversLean>> {
    return paginate<OwnerDriversDocument, OwnerDriversLean>(
      this.ownerDriversModel,
      {},
      query,
    );
  }

  findById(id: string): Promise<OwnerDriversLean | null> {
    return this.ownerDriversModel.findById(id).lean<OwnerDriversLean>().exec();
  }

  findByOwnerId(ownerId: string): Promise<OwnerDriversLean | null> {
    return this.ownerDriversModel
      .findOne({ owner: new Types.ObjectId(ownerId) })
      .lean<OwnerDriversLean>()
      .exec();
  }

  /**
   * The owners a user drives for: only the `owner` of each list that includes
   * them, so the (possibly long) driver arrays are never loaded.
   */
  async findOwnersByDriverId(
    driverId: string,
  ): Promise<{ owner: Types.ObjectId }[]> {
    return this.ownerDriversModel
      .find({ drivers: new Types.ObjectId(driverId) }, { owner: 1, _id: 0 })
      .lean<{ owner: Types.ObjectId }[]>()
      .exec();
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
  ): Promise<OwnerDriversLean> {
    try {
      return await this.upsertDriver(ownerId, driverId);
    } catch (error) {
      // Two concurrent first upserts for one owner: the loser hits the unique
      // owner index. The document exists by now, so one retry updates it.
      if (!isDuplicateKeyError(error)) throw error;
      return this.upsertDriver(ownerId, driverId);
    }
  }

  removeDriver(
    ownerId: string,
    driverId: string,
    session?: ClientSession,
  ): Promise<OwnerDriversLean | null> {
    return this.ownerDriversModel
      .findOneAndUpdate(
        { owner: new Types.ObjectId(ownerId) },
        { $pull: { drivers: new Types.ObjectId(driverId) } },
        { returnDocument: 'after', session },
      )
      .lean<OwnerDriversLean>()
      .exec();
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

  delete(
    id: string,
    session?: ClientSession,
  ): Promise<OwnerDriversLean | null> {
    return this.ownerDriversModel
      .findByIdAndDelete(id, { session })
      .lean<OwnerDriversLean>()
      .exec();
  }

  private async upsertDriver(
    ownerId: string,
    driverId: string,
  ): Promise<OwnerDriversLean> {
    const ownerDrivers = await this.ownerDriversModel
      .findOneAndUpdate(
        { owner: new Types.ObjectId(ownerId) },
        { $addToSet: { drivers: new Types.ObjectId(driverId) } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
      )
      .lean<OwnerDriversLean>()
      .exec();

    if (!ownerDrivers) {
      throw new Error('Owner drivers upsert returned no document');
    }

    return ownerDrivers;
  }
}
