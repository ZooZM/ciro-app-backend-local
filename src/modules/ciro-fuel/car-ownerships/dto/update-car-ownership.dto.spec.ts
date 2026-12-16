import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateCarOwnershipDto } from './update-car-ownership.dto';
import { OWNERSHIP_CATEGORY_MAX_LENGTH } from '../schema/car-ownership.schema';

async function check(category: unknown) {
  const dto = plainToInstance(UpdateCarOwnershipDto, { category });
  const errors = await validate(dto);
  return { dto, errors };
}

describe('UpdateCarOwnershipDto category', () => {
  it('accepts free text and trims it', async () => {
    const { dto, errors } = await check('  Weekend car  ');

    expect(errors).toHaveLength(0);
    expect(dto.category).toBe('Weekend car');
  });

  it.each([
    ['empty', ''],
    ['blank', '   '],
    ['too long', 'x'.repeat(OWNERSHIP_CATEGORY_MAX_LENGTH + 1)],
    ['not a string', 42],
    ['missing', undefined],
  ])('rejects %s', async (_name, category) => {
    const { errors } = await check(category);

    expect(errors).not.toHaveLength(0);
  });

  it('accepts exactly the maximum length', async () => {
    const { errors } = await check('x'.repeat(OWNERSHIP_CATEGORY_MAX_LENGTH));

    expect(errors).toHaveLength(0);
  });
});
