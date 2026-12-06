import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { ClientSession, Connection, Model, Types } from 'mongoose';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import {
  CarOwnership,
  CarOwnershipDocument,
} from './schema/car-ownership.schema';
import { Car, CarDocument } from '../cars/schemas/car.schema';

@Injectable()
export class CarOwnershipsRepository {
  constructor(
    @InjectModel(CarOwnership.name)
    private readonly carOwnershipsModel: Model<CarOwnershipDocument>,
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
    createCarOwnershipDto: CreateCarOwnershipDto,
    session?: ClientSession,
  ): Promise<CarOwnershipDocument> {
    const { owner, car, ...ownership } = createCarOwnershipDto;

    const [created] = await this.carOwnershipsModel.create(
      [
        {
          ...ownership,
          owner: new Types.ObjectId(owner),
          car: new Types.ObjectId(car),
        },
      ],
      { session },
    );
    return created;
  }

  async carExists(carId: string): Promise<boolean> {
    return !!(await this.carsModel.exists({ _id: carId }));
  }

  /** Matches on owner too, so a user can never touch another user's record. */
  async updateOwned(
    id: string,
    ownerId: string,
    updateCarOwnershipDto: UpdateCarOwnershipDto,
  ): Promise<CarOwnershipDocument | null> {
    return this.carOwnershipsModel.findOneAndUpdate(
      { _id: new Types.ObjectId(id), owner: new Types.ObjectId(ownerId) },
      { category: updateCarOwnershipDto.category },
      { returnDocument: 'after', runValidators: true },
    );
  }

  async findOwned(
    id: string,
    ownerId: string,
    session?: ClientSession,
  ): Promise<CarOwnershipDocument | null> {
    return this.carOwnershipsModel
      .findOne({
        _id: new Types.ObjectId(id),
        owner: new Types.ObjectId(ownerId),
      })
      .session(session ?? null);
  }

  async existsForOwnerAndCar(ownerId: string, carId: string): Promise<boolean> {
    return !!(await this.carOwnershipsModel.exists({
      owner: new Types.ObjectId(ownerId),
      car: new Types.ObjectId(carId),
    }));
  }

  async countByCarId(carId: string, session?: ClientSession): Promise<number> {
    return this.carOwnershipsModel
      .countDocuments({ car: new Types.ObjectId(carId) })
      .session(session ?? null);
  }

  /** Id of the main owner (`Car.owner`), or null when the car is missing. */
  async findCarOwnerId(
    carId: string,
    session?: ClientSession,
  ): Promise<string | null> {
    const car = await this.carsModel
      .findById(carId, { owner: 1 })
      .session(session ?? null)
      .lean();
    return car ? String(car.owner) : null;
  }

  /**
   * Like findCarOwnerId, but also writes the car, so concurrent transactions on
   * the same car conflict and retry instead of acting on stale counts.
   */
  async lockCarAndFindOwnerId(
    carId: string,
    session: ClientSession,
  ): Promise<string | null> {
    const car = await this.carsModel
      .findByIdAndUpdate(
        carId,
        { $set: { updatedAt: new Date() } },
        { session, projection: { owner: 1 }, returnDocument: 'after' },
      )
      .lean();
    return car ? String(car.owner) : null;
  }

  /** Conditional on the current owner, so concurrent transfers cannot both win. */
  async changeCarOwner(
    carId: string,
    fromOwnerId: string,
    toOwnerId: string,
    session?: ClientSession,
  ): Promise<boolean> {
    const result = await this.carsModel.updateOne(
      {
        _id: new Types.ObjectId(carId),
        owner: new Types.ObjectId(fromOwnerId),
      },
      { owner: new Types.ObjectId(toOwnerId) },
      { session },
    );
    return result.modifiedCount === 1;
  }

  /** The owner's record for the car, created if they have none. */
  async findOrCreate(
    ownerId: string,
    carId: string,
    category: string,
    session?: ClientSession,
  ): Promise<CarOwnershipDocument> {
    const filter = {
      owner: new Types.ObjectId(ownerId),
      car: new Types.ObjectId(carId),
    };

    return this.carOwnershipsModel.findOneAndUpdate(
      filter,
      { $setOnInsert: { category } },
      { upsert: true, returnDocument: 'after', session },
    );
  }

  async deleteAllByCarAndOwner(
    carId: string,
    ownerId: string,
    session?: ClientSession,
  ): Promise<void> {
    await this.carOwnershipsModel.deleteMany(
      {
        car: new Types.ObjectId(carId),
        owner: new Types.ObjectId(ownerId),
      },
      { session },
    );
  }

  async findById(
    id: string,
    session?: ClientSession,
  ): Promise<CarOwnershipDocument | null> {
    return this.carOwnershipsModel.findById(id).session(session ?? null);
  }

  async delete(
    id: string,
    session?: ClientSession,
  ): Promise<CarOwnershipDocument | null> {
    return this.carOwnershipsModel.findByIdAndDelete(id, { session });
  }

  async deleteAllByCarId(
    carId: string,
    session?: ClientSession,
  ): Promise<void> {
    await this.carOwnershipsModel.deleteMany(
      { car: new Types.ObjectId(carId) },
      { session },
    );
  }

  async findAllByOwnerId(ownerId: string): Promise<CarOwnershipDocument[]> {
    return this.carOwnershipsModel.find({ owner: ownerId });
  }
}
