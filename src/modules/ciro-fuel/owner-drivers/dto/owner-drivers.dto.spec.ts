import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AddOwnerDriverDto } from './add-owner-driver.dto';
import { CreateOwnerDriversDto } from './create-owner-drivers.dto';

const ownerId = '507f1f77bcf86cd799439011';
const driverId = '507f191e810c19729de860ea';

async function failedFields<T extends object>(
  cls: new () => T,
  plain: object,
): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  return errors.map((error) => error.property);
}

describe('CreateOwnerDriversDto', () => {
  it('accepts an owner with drivers', async () => {
    await expect(
      failedFields(CreateOwnerDriversDto, {
        owner: ownerId,
        drivers: [driverId],
      }),
    ).resolves.toEqual([]);
  });

  it('accepts an owner without drivers', async () => {
    await expect(
      failedFields(CreateOwnerDriversDto, { owner: ownerId }),
    ).resolves.toEqual([]);
  });

  it.each([
    ['missing owner', { drivers: [driverId] }, 'owner'],
    ['invalid owner', { owner: 'abc' }, 'owner'],
    ['drivers not an array', { owner: ownerId, drivers: driverId }, 'drivers'],
    ['invalid driver id', { owner: ownerId, drivers: ['abc'] }, 'drivers'],
    [
      'duplicate drivers',
      { owner: ownerId, drivers: [driverId, driverId] },
      'drivers',
    ],
    ['unknown field', { owner: ownerId, extra: true }, 'extra'],
  ])('rejects %s', async (_, plain, field) => {
    await expect(failedFields(CreateOwnerDriversDto, plain)).resolves.toContain(
      field,
    );
  });
});

describe('AddOwnerDriverDto', () => {
  it('accepts a valid driver id', async () => {
    await expect(
      failedFields(AddOwnerDriverDto, { driver: driverId }),
    ).resolves.toEqual([]);
  });

  it.each([
    ['missing driver', {}],
    ['invalid driver', { driver: 'abc' }],
  ])('rejects %s', async (_, plain) => {
    await expect(failedFields(AddOwnerDriverDto, plain)).resolves.toContain(
      'driver',
    );
  });
});
