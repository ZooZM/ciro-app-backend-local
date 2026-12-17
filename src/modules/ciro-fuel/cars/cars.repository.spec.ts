import { Types } from 'mongoose';
import { CarsRepository } from './cars.repository';
import { CreateCarDto } from './dto/create-car.dto';

describe('CarsRepository (B-18)', () => {
  const lean = (value: unknown) => ({
    lean: () => ({ exec: () => Promise.resolve(value) }),
    select: () => ({
      lean: () => ({ exec: () => Promise.resolve(value) }),
    }),
  });
  let cars: Record<string, jest.Mock>;
  let verifications: { exists: jest.Mock };
  let repo: CarsRepository;
  const id = '507f1f77bcf86cd799439012';
  /** Arguments of the n-th `findOneAndUpdate` call. */
  const updateCall = (n: number) =>
    cars.findOneAndUpdate.mock.calls[n] as unknown[];
  const ownerId = '507f1f77bcf86cd799439011';

  beforeEach(() => {
    cars = {
      create: jest.fn().mockResolvedValue({}),
      find: jest.fn().mockReturnValue(lean([])),
      findById: jest.fn().mockReturnValue(lean(null)),
      findOne: jest.fn().mockReturnValue(lean(null)),
      findOneAndUpdate: jest.fn().mockResolvedValue({}),
      updateOne: jest.fn().mockResolvedValue({}),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    verifications = { exists: jest.fn() };
    repo = new CarsRepository(cars as never, verifications as never);
  });

  it('saves the plate key with the car, Arabic folded to Latin', async () => {
    cars.create.mockResolvedValue([{}]);
    await repo.create({
      licensePlate: 'ا ب ح ١٢٣٤',
      owner: ownerId,
      image: '/img.png',
    } as CreateCarDto & { image: string });
    expect(cars.create).toHaveBeenCalledWith(
      [expect.objectContaining({ plateKey: 'ABJ1234' })],
      { session: undefined },
    );
  });

  it('updates the plate key when the plate changes, not otherwise', async () => {
    await repo.updateOwned(id, ownerId, { licensePlate: 'ABJ1234' });
    expect(updateCall(0)[0]).toEqual({
      _id: new Types.ObjectId(id),
      owner: new Types.ObjectId(ownerId),
      deletedAt: null,
    });
    expect(updateCall(0)[1]).toMatchObject({
      plateKey: 'ABJ1234',
    });
    await repo.updateOwned(id, ownerId, { model: 'Corolla' });
    expect(updateCall(1)[1]).not.toHaveProperty('plateKey');
  });

  it('delete sets deletedAt and isActive false, and frees the plate and the tag', async () => {
    await repo.remove(id);
    const [filter, update] = cars.findOneAndUpdate.mock.calls[0] as [
      Record<string, unknown>,
      { $set: { deletedAt: Date; isActive: boolean }; $unset: object },
    ];
    expect(filter).toEqual({ _id: new Types.ObjectId(id), deletedAt: null });
    expect(update.$set.deletedAt).toBeInstanceOf(Date);
    expect(update.$set.isActive).toBe(false);
    expect(update.$unset).toEqual({ plateKey: 1, nfcId: 1 });
  });

  it('unpairing unsets the tag on a live car of the owner (B-26)', async () => {
    await repo.unpairTagOwned(id, ownerId);
    expect(updateCall(0)[0]).toEqual({
      _id: new Types.ObjectId(id),
      owner: new Types.ObjectId(ownerId),
      deletedAt: null,
    });
    // `$unset`, never `nfcId: null`: the sparse unique index counts null.
    expect(updateCall(0)[1]).toEqual({ $unset: { nfcId: 1 } });
  });

  it('the owner delete matches on owner too', async () => {
    await repo.removeOwned(id, ownerId);
    expect(updateCall(0)[0]).toEqual({
      _id: new Types.ObjectId(id),
      owner: new Types.ObjectId(ownerId),
      deletedAt: null,
    });
  });

  it('deleted cars do not count as driven', async () => {
    await repo.countDrivenByOwner(ownerId, ownerId, id);
    expect(cars.countDocuments).toHaveBeenCalledWith(
      expect.objectContaining({ deletedAt: null }),
    );
  });

  it('a deleted car still resolves by id for history', async () => {
    await repo.findById(id);
    expect(cars.findById).toHaveBeenCalledWith(id);
  });

  it('a deleted car is not found by its tag', async () => {
    await repo.findActiveByNfcId('X');
    expect(cars.findOne).toHaveBeenCalledWith({
      nfcId: 'X',
      isActive: true,
      deletedAt: null,
    });
  });

  it('hasOpenSession looks for open, non-idle sessions on the car', async () => {
    verifications.exists.mockResolvedValue({ _id: new Types.ObjectId() });
    const since = new Date();
    await expect(repo.hasOpenSession(id, since)).resolves.toBe(true);
    const filter = verifications.exists.mock.calls[0][0] as Record<
      string,
      unknown
    >;
    expect(filter.updatedAt).toEqual({ $gte: since });
    expect(filter.status).toHaveProperty('$in');

    verifications.exists.mockResolvedValue(null);
    await expect(repo.hasOpenSession(id, since)).resolves.toBe(false);
  });

  it('backfills the plate key on cars saved before B-18', async () => {
    cars.find.mockReturnValue(
      lean([{ _id: new Types.ObjectId(id), licensePlate: 'أبح1234' }]),
    );
    await expect(repo.backfillPlateKeys()).resolves.toBe(1);
    expect(cars.find).toHaveBeenCalledWith({
      plateKey: { $exists: false },
      deletedAt: null,
    });
    expect(cars.updateOne).toHaveBeenCalledWith(
      { _id: expect.anything() },
      { $set: { plateKey: 'ABJ1234' } },
    );
  });

  it('a clash during backfill skips that car and goes on', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    cars.find.mockReturnValue(
      lean([
        { _id: new Types.ObjectId(), licensePlate: 'ABJ1234' },
        { _id: new Types.ObjectId(), licensePlate: 'ABJ5678' },
      ]),
    );
    cars.updateOne
      .mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 11000 }))
      .mockResolvedValueOnce({});
    await expect(repo.backfillPlateKeys()).resolves.toBe(1);
  });
});
