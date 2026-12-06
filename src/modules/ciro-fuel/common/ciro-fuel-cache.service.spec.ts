import { Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import type Redis from 'ioredis';
import { CiroFuelCacheService } from './ciro-fuel-cache.service';

/** The few ioredis commands the cache uses, over a Map. */
class FakeRedis {
  readonly store = new Map<string, string>();
  readonly ttls = new Map<string, number>();
  down = false;

  get = jest.fn((key: string) => {
    this.assertUp();
    return Promise.resolve(this.store.get(key) ?? null);
  });

  set = jest.fn((key: string, value: string, ...args: (string | number)[]) => {
    this.assertUp();
    if (args.includes('NX') && this.store.has(key)) {
      return Promise.resolve(null);
    }
    this.store.set(key, value);
    const ex = args.indexOf('EX');
    if (ex >= 0) this.ttls.set(key, Number(args[ex + 1]));
    return Promise.resolve('OK');
  });

  incr = jest.fn((key: string) => {
    this.assertUp();
    const next = Number(this.store.get(key) ?? '0') + 1;
    this.store.set(key, String(next));
    return Promise.resolve(next);
  });

  private assertUp(): void {
    if (this.down) throw new Error('connection refused');
  }
}

describe('CiroFuelCacheService', () => {
  let redis: FakeRedis;
  let cache: CiroFuelCacheService;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    redis = new FakeRedis();
    cache = new CiroFuelCacheService(redis as unknown as Redis);
  });

  afterEach(() => jest.restoreAllMocks());

  it('loads on a miss and stores the value with its TTL', async () => {
    const loader = jest.fn().mockResolvedValue({ name: 'Central' });

    await expect(
      cache.getOrLoad('stations', 'id:1', 600, loader),
    ).resolves.toEqual({ name: 'Central' });

    expect(loader).toHaveBeenCalledTimes(1);
    const valueKey = [...redis.store.keys()].find((k) => k.endsWith(':id:1'));
    expect(valueKey).toMatch(/^ciro-fuel:cache:stations:v\d+:id:1$/);
    expect(redis.ttls.get(valueKey!)).toBe(600);
  });

  it('serves a hit without calling the loader', async () => {
    await cache.getOrLoad('stations', 'id:1', 600, () =>
      Promise.resolve({ name: 'Central' }),
    );
    const loader = jest.fn();

    await expect(
      cache.getOrLoad('stations', 'id:1', 600, loader),
    ).resolves.toEqual({ name: 'Central' });
    expect(loader).not.toHaveBeenCalled();
  });

  it('revives dates and ObjectId _ids on a hit', async () => {
    const id = new Types.ObjectId('507f1f77bcf86cd799439011');
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    await cache.getOrLoad('stations', 'id:1', 600, () =>
      Promise.resolve({ _id: id, createdAt, updatedAt: createdAt }),
    );

    const hit = await cache.getOrLoad<{
      _id: Types.ObjectId;
      createdAt: Date;
    }>('stations', 'id:1', 600, jest.fn());

    expect(hit._id).toBeInstanceOf(Types.ObjectId);
    expect(hit._id.equals(id)).toBe(true);
    expect(hit.createdAt).toEqual(createdAt);
  });

  it('keeps a non-ObjectId _id as a string', async () => {
    await cache.getOrLoad('fuel-prices', 'current', 60, () =>
      Promise.resolve({ _id: 'fuel_prices' }),
    );

    await expect(
      cache.getOrLoad('fuel-prices', 'current', 60, jest.fn()),
    ).resolves.toEqual({ _id: 'fuel_prices' });
  });

  it('does not cache null', async () => {
    await cache.getOrLoad('stations', 'id:1', 600, () => Promise.resolve(null));
    const loader = jest.fn().mockResolvedValue({ name: 'New' });

    await expect(
      cache.getOrLoad('stations', 'id:1', 600, loader),
    ).resolves.toEqual({ name: 'New' });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('serves fresh data after invalidate', async () => {
    await cache.getOrLoad('stations', 'id:1', 600, () =>
      Promise.resolve({ name: 'Old' }),
    );
    await cache.invalidate('stations');

    await expect(
      cache.getOrLoad('stations', 'id:1', 600, () =>
        Promise.resolve({ name: 'New' }),
      ),
    ).resolves.toEqual({ name: 'New' });
  });

  it('ignores a stale value written by a read that started before invalidate', async () => {
    // A slow reader: reads the generation, then its DB load stalls.
    let finishLoad!: (value: { name: string }) => void;
    const slowRead = cache.getOrLoad(
      'stations',
      'id:1',
      600,
      () =>
        new Promise<{ name: string }>((resolve) => {
          finishLoad = resolve;
        }),
    );
    await new Promise((resolve) => setImmediate(resolve));

    // Meanwhile a write lands and invalidates.
    await cache.invalidate('stations');

    // The slow reader finishes with the old data and stores it.
    finishLoad({ name: 'Old' });
    await expect(slowRead).resolves.toEqual({ name: 'Old' });

    // The next reader does not see it.
    await expect(
      cache.getOrLoad('stations', 'id:1', 600, () =>
        Promise.resolve({ name: 'New' }),
      ),
    ).resolves.toEqual({ name: 'New' });
  });

  it('invalidates one namespace only', async () => {
    await cache.getOrLoad('fuel-prices', 'current', 60, () =>
      Promise.resolve({ diesel: 1 }),
    );
    await cache.invalidate('stations');
    const loader = jest.fn();

    await expect(
      cache.getOrLoad('fuel-prices', 'current', 60, loader),
    ).resolves.toEqual({ diesel: 1 });
    expect(loader).not.toHaveBeenCalled();
  });

  it('starts a missing generation at the current time', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);

    await cache.getOrLoad('stations', 'id:1', 600, () =>
      Promise.resolve({ name: 'Central' }),
    );

    expect(redis.store.get('ciro-fuel:cache:stations:gen')).toBe(
      '1700000000000',
    );
  });

  it('falls through to the loader when Redis is down', async () => {
    redis.down = true;
    const loader = jest.fn().mockResolvedValue({ name: 'Central' });

    await expect(
      cache.getOrLoad('stations', 'id:1', 600, loader),
    ).resolves.toEqual({ name: 'Central' });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('does not throw from invalidate when Redis is down, and retries', async () => {
    redis.down = true;

    await expect(cache.invalidate('stations')).resolves.toBeUndefined();
    expect(redis.get).toHaveBeenCalledTimes(3);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  it('propagates loader errors', async () => {
    await expect(
      cache.getOrLoad('stations', 'id:1', 600, () =>
        Promise.reject(new Error('db down')),
      ),
    ).rejects.toThrow('db down');
  });
});
