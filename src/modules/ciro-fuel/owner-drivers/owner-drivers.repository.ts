import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import {
  OwnerDrivers,
  OwnerDriversDocument,
} from './schemas/owner-drivers.schema';

@Injectable()
export class OwnerDriversRepository {
  constructor(
    @InjectModel(OwnerDrivers.name)
    private readonly ownerDriversModel: Model<OwnerDriversDocument>,
  ) {}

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
  ): Promise<OwnerDriversDocument | null> {
    return this.ownerDriversModel.findOneAndUpdate(
      { owner: new Types.ObjectId(ownerId) },
      { $pull: { drivers: new Types.ObjectId(driverId) } },
      { returnDocument: 'after' },
    );
  }

  async delete(id: string): Promise<OwnerDriversDocument | null> {
    return this.ownerDriversModel.findByIdAndDelete(id);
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
