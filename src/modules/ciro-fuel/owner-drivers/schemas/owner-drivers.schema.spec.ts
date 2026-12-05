import mongoose, { Types } from 'mongoose';
import {
  DUPLICATE_DRIVERS_MESSAGE,
  OWNER_IN_DRIVERS_MESSAGE,
  OwnerDrivers,
  OwnerDriversSchema,
} from './owner-drivers.schema';

// Validation runs in memory: no database connection is opened.
describe('OwnerDriversSchema', () => {
  const OwnerDriversModel = mongoose.model(
    `${OwnerDrivers.name}SchemaSpec`,
    OwnerDriversSchema,
  );
  const ownerId = new Types.ObjectId('507f1f77bcf86cd799439011');
  const driverId = new Types.ObjectId('507f191e810c19729de860ea');

  const validationErrors = async (
    doc: InstanceType<typeof OwnerDriversModel>,
  ) => {
    try {
      await doc.validate();
      return {};
    } catch (error) {
      return (error as mongoose.Error.ValidationError).errors;
    }
  };

  it('accepts an owner with distinct drivers', async () => {
    const doc = new OwnerDriversModel({ owner: ownerId, drivers: [driverId] });

    await expect(validationErrors(doc)).resolves.toEqual({});
  });

  it('defaults drivers to an empty array', async () => {
    const doc = new OwnerDriversModel({ owner: ownerId });

    expect(doc.drivers).toHaveLength(0);
    await expect(validationErrors(doc)).resolves.toEqual({});
  });

  it('requires owner', async () => {
    const errors = await validationErrors(new OwnerDriversModel({}));

    expect(errors.owner).toBeDefined();
  });

  it('rejects duplicate drivers', async () => {
    const errors = await validationErrors(
      new OwnerDriversModel({ owner: ownerId, drivers: [driverId, driverId] }),
    );

    expect(errors.drivers?.message).toBe(DUPLICATE_DRIVERS_MESSAGE);
  });

  it('rejects the owner as one of their own drivers', async () => {
    const errors = await validationErrors(
      new OwnerDriversModel({ owner: ownerId, drivers: [ownerId] }),
    );

    expect(errors.drivers?.message).toBe(OWNER_IN_DRIVERS_MESSAGE);
  });

  it('rejects non-ObjectId drivers', async () => {
    const errors = await validationErrors(
      new OwnerDriversModel({ owner: ownerId, drivers: ['not-an-id'] }),
    );

    expect(Object.keys(errors).some((path) => path.startsWith('drivers'))).toBe(
      true,
    );
  });

  it('declares a unique index on owner', () => {
    expect(OwnerDriversSchema.indexes()).toContainEqual([
      { owner: 1 },
      expect.objectContaining({ unique: true }),
    ]);
  });
});
