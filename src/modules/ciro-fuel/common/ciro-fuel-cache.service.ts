import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { Types } from 'mongoose';

export type CiroFuelCacheNamespace = 'fuel-prices' | 'stations';

const KEY_PREFIX = 'ciro-fuel:cache';
const INVALIDATE_ATTEMPTS = 3;
const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

/**
 * Read-through Redis cache with generation-versioned keys.
 *
 * Values live under `ciro-fuel:cache:<ns>:v<gen>:<key>`. `invalidate(ns)`
 * increments the namespace generation, so every older key becomes unreachable
 * at once and expires by its TTL. A reader that loaded old data before the
 * increment writes it under the old generation, where nobody reads it, so a
 * write is never undone by a slow read.
 *
 * Redis errors never fail a request: reads fall through to the loader.
 * Values round-trip through JSON: `createdAt`/`updatedAt` come back as Dates
 * and 24-hex `_id`s as ObjectIds; any other ObjectId comes back as a string.
 * Cache only lean, plain objects.
 */
@Injectable()
export class CiroFuelCacheService {
  private readonly logger = new Logger(CiroFuelCacheService.name);

  constructor(@Inject('REDIS_CLIENT') private readonly redis: Redis) {}

  async getOrLoad<T>(
    ns: CiroFuelCacheNamespace,
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>,
  ): Promise<T> {
    let valueKey: string | null = null;
    try {
      const generation = await this.currentGeneration(ns);
      valueKey = `${KEY_PREFIX}:${ns}:v${generation}:${key}`;
      const hit = await this.redis.get(valueKey);
      if (hit !== null) return JSON.parse(hit, revive) as T;
    } catch (error) {
      this.warn(`read ${ns}:${key}`, error);
      valueKey = null;
    }

    const value = await loader();
    // Misses (null) are not cached, so a later create is seen at once.
    if (valueKey && value !== null && value !== undefined) {
      try {
        await this.redis.set(valueKey, JSON.stringify(value), 'EX', ttlSeconds);
      } catch (error) {
        this.warn(`write ${ns}:${key}`, error);
      }
    }
    return value;
  }

  /**
   * Makes every cached value of `ns` unreachable. Call it after the database
   * write succeeds. Retries, then logs an error: a lost invalidation leaves
   * stale values for at most their TTL, which is why money paths read the
   * database directly instead of through this cache.
   */
  async invalidate(ns: CiroFuelCacheNamespace): Promise<void> {
    for (let attempt = 1; attempt <= INVALIDATE_ATTEMPTS; attempt++) {
      try {
        await this.currentGeneration(ns);
        await this.redis.incr(generationKey(ns));
        return;
      } catch (error) {
        if (attempt === INVALIDATE_ATTEMPTS) {
          this.logger.error(
            `Cache invalidation of ${ns} failed: ${errorMessage(error)}`,
          );
        }
      }
    }
  }

  /**
   * A missing generation (first use, or evicted) starts at the current time,
   * so it can never land on an older generation whose keys are still alive.
   */
  private async currentGeneration(ns: CiroFuelCacheNamespace): Promise<string> {
    const key = generationKey(ns);
    const generation = await this.redis.get(key);
    if (generation !== null) return generation;

    await this.redis.set(key, String(Date.now()), 'NX');
    const created = await this.redis.get(key);
    if (created === null) throw new Error(`No cache generation for ${ns}`);
    return created;
  }

  private warn(action: string, error: unknown): void {
    this.logger.warn(`Cache ${action} failed: ${errorMessage(error)}`);
  }
}

function generationKey(ns: CiroFuelCacheNamespace): string {
  return `${KEY_PREFIX}:${ns}:gen`;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function revive(key: string, value: unknown): unknown {
  if (typeof value !== 'string') return value;
  if (key === 'createdAt' || key === 'updatedAt') return new Date(value);
  if (key === '_id' && OBJECT_ID_PATTERN.test(value)) {
    return new Types.ObjectId(value);
  }
  return value;
}
