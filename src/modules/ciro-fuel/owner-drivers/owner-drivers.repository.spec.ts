import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Car } from '../cars/schemas/car.schema';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { OwnerDriversRepository } from './owner-drivers.repository';
import { OwnerDrivers } from './schemas/owner-drivers.schema';

describe('OwnerDriversRepository', () => {
  let repository: OwnerDriversRepository;
  let ownerDriversModel: {
    create: jest.Mock;
    findOne: jest.Mock;
    exists: jest.Mock;
    findOneAndUpdate: jest.Mock;
  };

  const ownerId = '507f1f77bcf86cd799439011';
  const driverId = '507f191e810c19729de860ea';
  const ownerDrivers = {
    owner: new Types.ObjectId(ownerId),
    drivers: [new Types.ObjectId(driverId)],
  };
  const expectedFilter = { owner: new Types.ObjectId(ownerId) };
  const expectedAddUpdate = {
    $addToSet: { drivers: new Types.ObjectId(driverId) },
  };
  const expectedUpsertOptions = {
    upsert: true,
    returnDocument: 'after',
    setDefaultsOnInsert: true,
  };

  let carsModel: { updateMany: jest.Mock };

  /** A query whose `.lean().exec()` settles with what `settle` returns. */
  const leanQuery = (settle: () => Promise<unknown>) => ({
    lean: () => ({ exec: settle }),
  });
  const resolvesTo = (value: unknown) =>
    leanQuery(() => Promise.resolve(value));
  const rejectsWith = (error: unknown) =>
    leanQuery(() => Promise.reject(error as Error));

  beforeEach(async () => {
    carsModel = { updateMany: jest.fn().mockResolvedValue({}) };
    ownerDriversModel = {
      create: jest.fn().mockResolvedValue(ownerDrivers),
      findOne: jest.fn().mockReturnValue(resolvesTo(ownerDrivers)),
      exists: jest.fn().mockResolvedValue(null),
      findOneAndUpdate: jest.fn().mockReturnValue(resolvesTo(ownerDrivers)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OwnerDriversRepository,
        {
          provide: getModelToken(OwnerDrivers.name),
          useValue: ownerDriversModel,
        },
        { provide: getModelToken(Car.name), useValue: carsModel },
        { provide: getConnectionToken(), useValue: {} },
      ],
    }).compile();

    repository = module.get<OwnerDriversRepository>(OwnerDriversRepository);
  });

  it('creates with ObjectId owner and drivers', async () => {
    await expect(repository.create(ownerId, [driverId])).resolves.toBe(
      ownerDrivers,
    );
    expect(ownerDriversModel.create).toHaveBeenCalledWith({
      owner: new Types.ObjectId(ownerId),
      drivers: [new Types.ObjectId(driverId)],
    });
  });

  it('finds by owner ObjectId', async () => {
    await repository.findByOwnerId(ownerId);
    expect(ownerDriversModel.findOne).toHaveBeenCalledWith(expectedFilter);
  });

  it('checks existence by owner ObjectId', async () => {
    await repository.existsByOwnerId(ownerId);
    expect(ownerDriversModel.exists).toHaveBeenCalledWith(expectedFilter);
  });

  describe('addDriver', () => {
    it('upserts the owner document with $addToSet', async () => {
      await expect(repository.addDriver(ownerId, driverId)).resolves.toBe(
        ownerDrivers,
      );
      expect(ownerDriversModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
      expect(ownerDriversModel.findOneAndUpdate).toHaveBeenCalledWith(
        expectedFilter,
        expectedAddUpdate,
        expectedUpsertOptions,
      );
    });

    it('retries once after a duplicate-key race on the owner index', async () => {
      ownerDriversModel.findOneAndUpdate
        .mockReturnValueOnce(
          rejectsWith(
            Object.assign(new Error('E11000 duplicate key'), { code: 11000 }),
          ),
        )
        .mockReturnValueOnce(resolvesTo(ownerDrivers));

      await expect(repository.addDriver(ownerId, driverId)).resolves.toBe(
        ownerDrivers,
      );
      expect(ownerDriversModel.findOneAndUpdate).toHaveBeenCalledTimes(2);
    });

    it('does not retry other errors', async () => {
      const error = new Error('connection lost');
      ownerDriversModel.findOneAndUpdate.mockReturnValue(rejectsWith(error));

      await expect(repository.addDriver(ownerId, driverId)).rejects.toBe(error);
      expect(ownerDriversModel.findOneAndUpdate).toHaveBeenCalledTimes(1);
    });

    it('throws when the upsert returns no document', async () => {
      ownerDriversModel.findOneAndUpdate.mockReturnValue(resolvesTo(null));

      await expect(repository.addDriver(ownerId, driverId)).rejects.toThrow(
        'Owner drivers upsert returned no document',
      );
    });
  });

  it('removes a driver with $pull', async () => {
    await repository.removeDriver(ownerId, driverId);

    expect(ownerDriversModel.findOneAndUpdate).toHaveBeenCalledWith(
      expectedFilter,
      { $pull: { drivers: new Types.ObjectId(driverId) } },
      { returnDocument: 'after', session: undefined },
    );
  });

  it('pulls drivers off every car the owner owns', async () => {
    const session = {} as never;

    await repository.pullDriversFromOwnerCars(ownerId, [driverId], session);

    expect(carsModel.updateMany).toHaveBeenCalledWith(
      { owner: new Types.ObjectId(ownerId) },
      { $pullAll: { drivers: [new Types.ObjectId(driverId)] } },
      { session },
    );
  });

  it('skips the car update when there are no drivers', async () => {
    await repository.pullDriversFromOwnerCars(ownerId, []);

    expect(carsModel.updateMany).not.toHaveBeenCalled();
  });
});
