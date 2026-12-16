import { BadRequestException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { mapPage, paginate } from './pagination';

interface Row {
  _id: Types.ObjectId | string;
  createdAt: Date;
}

/** The chainable query methods `paginate` calls. */
interface FakeQuery {
  sort: jest.Mock<FakeQuery>;
  limit: jest.Mock<FakeQuery>;
  session: jest.Mock<FakeQuery>;
  lean: jest.Mock<FakeQuery>;
  exec: jest.Mock<Promise<Row[]>>;
}

/** Records the query `paginate` builds and returns `rows` from it. */
function fakeModel(rows: Row[]) {
  const calls: { filter?: unknown; limit?: number } = {};
  const query: FakeQuery = {
    sort: jest.fn(() => query),
    limit: jest.fn((n: number) => {
      calls.limit = n;
      return query;
    }),
    session: jest.fn(() => query),
    lean: jest.fn(() => query),
    exec: jest.fn(() => Promise.resolve(rows.slice(0, calls.limit))),
  };
  const model = {
    find: jest.fn((filter: unknown) => {
      calls.filter = filter;
      return query;
    }),
  };
  return { model: model as unknown as Model<Row>, calls, query };
}

function rowsOf(count: number, idType: 'objectId' | 'string'): Row[] {
  return Array.from({ length: count }, (_, i) => ({
    _id:
      idType === 'objectId'
        ? new Types.ObjectId()
        : `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    createdAt: new Date(Date.UTC(2026, 0, 1) - i * 1000),
  }));
}

describe('paginate', () => {
  it('fetches limit + 1, newest first, and ends without a cursor', async () => {
    const { model, calls, query } = fakeModel(rowsOf(3, 'objectId'));

    const page = await paginate(model, { owner: 'x' }, { limit: 5 });

    expect(calls.filter).toEqual({ owner: 'x' });
    expect(calls.limit).toBe(6);
    expect(query.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(page.items).toHaveLength(3);
    expect(page.nextCursor).toBeNull();
  });

  it.each([
    [undefined, 31],
    [0, 31],
    [1000, 101],
    [10, 11],
  ])('clamps limit %p to fetch %p rows', async (limit, fetched) => {
    const { model, calls } = fakeModel([]);

    await paginate(model, {}, { limit });

    expect(calls.limit).toBe(fetched);
  });

  it('returns a cursor that resumes after the last item (ObjectId ids)', async () => {
    const rows = rowsOf(3, 'objectId');
    const first = fakeModel(rows);

    const page = await paginate(first.model, { owner: 'x' }, { limit: 2 });

    expect(page.items).toEqual(rows.slice(0, 2));
    expect(page.nextCursor).toEqual(expect.any(String));

    const second = fakeModel([]);
    await paginate(
      second.model,
      { owner: 'x' },
      { limit: 2, cursor: page.nextCursor ?? undefined },
    );
    const last = rows[1];
    expect(second.calls.filter).toEqual({
      $and: [
        { owner: 'x' },
        {
          $or: [
            { createdAt: { $lt: last.createdAt } },
            { createdAt: last.createdAt, _id: { $lt: last._id } },
          ],
        },
      ],
    });
  });

  it('compares string ids as strings (UUID ids)', async () => {
    const rows = rowsOf(2, 'string');
    const first = fakeModel(rows);

    const page = await paginate(
      first.model,
      {},
      { limit: 1 },
      { idType: 'string' },
    );

    const second = fakeModel([]);
    await paginate(
      second.model,
      {},
      { limit: 1, cursor: page.nextCursor ?? undefined },
      { idType: 'string' },
    );
    expect(second.calls.filter).toEqual({
      $and: [
        {},
        {
          $or: [
            { createdAt: { $lt: rows[0].createdAt } },
            { createdAt: rows[0].createdAt, _id: { $lt: rows[0]._id } },
          ],
        },
      ],
    });
  });

  it.each(['objectId', 'string'] as const)(
    'rejects a malformed cursor with 400 (%s ids)',
    async (idType) => {
      const { model } = fakeModel([]);
      const garbage = Buffer.from('not-a-cursor').toString('base64url');

      await expect(
        paginate(model, {}, { cursor: garbage }, { idType }),
      ).rejects.toBeInstanceOf(BadRequestException);
    },
  );
});

describe('mapPage', () => {
  it('maps the items and keeps the cursor', () => {
    expect(mapPage({ items: [1, 2], nextCursor: 'c' }, (n) => n * 10)).toEqual({
      items: [10, 20],
      nextCursor: 'c',
    });
  });
});
