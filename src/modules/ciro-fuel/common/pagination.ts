import { BadRequestException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import {
  ClientSession,
  Model,
  ProjectionType,
  QueryFilter,
  Types,
} from 'mongoose';
import {
  beforeCursor,
  clampLimit,
  decodeCursor,
  encodeCursor,
  MAX_PAGE_LIMIT,
  Page,
} from '../../family-core/pagination';

export type { Page } from '../../family-core/pagination';

/** `?cursor=<opaque>&limit=<1..100, default 30>`, newest first. */
export class CursorQueryDto {
  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE_LIMIT)
  limit?: number;
}

/** What `paginate` reads from a query; `CursorQueryDto` satisfies it. */
export interface CursorQuery {
  cursor?: string;
  limit?: number;
}

/** Maps a page's items, keeping its cursor. */
export function mapPage<T, U>(page: Page<T>, fn: (item: T) => U): Page<U> {
  return {
    items: page.items.map((item) => fn(item)),
    nextCursor: page.nextCursor,
  };
}

export interface PaginateOptions<T> {
  projection?: ProjectionType<T>;
  session?: ClientSession;
  /**
   * Type of the collection's `_id`. Default `objectId`; use `string` for
   * collections keyed by UUIDs (fuel transactions), so the cursor tiebreak
   * compares strings with strings.
   */
  idType?: 'objectId' | 'string';
}

type Paginatable = { _id: Types.ObjectId | string; createdAt?: Date };

const MAX_STRING_ID_LENGTH = 64;

function invalidCursor(): BadRequestException {
  return new BadRequestException({
    message: 'Invalid cursor',
    error: 'Bad Request',
  });
}

/** Cursor for string `_id`s, same `<ms>:<id>` base64url format as ObjectIds. */
function decodeStringIdCursor(
  cursor?: string,
): { createdAt: Date; id: string } | undefined {
  if (!cursor) return undefined;
  const raw = Buffer.from(cursor, 'base64url').toString();
  const separator = raw.indexOf(':');
  const ms = raw.slice(0, separator);
  const id = raw.slice(separator + 1);
  if (
    separator < 1 ||
    !/^\d+$/.test(ms) ||
    id.length === 0 ||
    id.length > MAX_STRING_ID_LENGTH
  ) {
    throw invalidCursor();
  }
  return { createdAt: new Date(Number(ms)), id };
}

function cursorFilterFor(
  cursor: string | undefined,
  idType: 'objectId' | 'string',
): Record<string, unknown> {
  if (idType === 'objectId') return beforeCursor(decodeCursor(cursor));

  const decoded = decodeStringIdCursor(cursor);
  if (!decoded) return {};
  return {
    $or: [
      { createdAt: { $lt: decoded.createdAt } },
      { createdAt: decoded.createdAt, _id: { $lt: decoded.id } },
    ],
  };
}

/**
 * One page of `filter`, newest first by `createdAt` with an `_id` tiebreak.
 * Fetches `limit + 1` rows to know whether another page exists. Rows are lean.
 * The collection needs an index matching `{ <filter fields>, createdAt: -1, _id: -1 }`.
 */
export async function paginate<T, R extends Paginatable = T & Paginatable>(
  model: Model<T>,
  filter: Record<string, unknown>,
  query: CursorQuery,
  options: PaginateOptions<T> = {},
): Promise<Page<R>> {
  const limit = clampLimit(query.limit);
  const cursorFilter = cursorFilterFor(
    query.cursor,
    options.idType ?? 'objectId',
  );
  // QueryFilter<T> is a conditional type on the generic T, so TypeScript cannot
  // relate a plain record to it directly; callers build filters on real paths.
  const fullFilter = (Object.keys(cursorFilter).length > 0
    ? { $and: [filter, cursorFilter] }
    : filter) as unknown as QueryFilter<T>;

  const rows = (await model
    .find(fullFilter, options.projection ?? null)
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .session(options.session ?? null)
    .lean()
    .exec()) as unknown as R[];

  const items = rows.slice(0, limit);
  const last = items[items.length - 1];
  return {
    items,
    nextCursor:
      rows.length > limit && last
        ? encodeCursor(last.createdAt ?? new Date(0), last._id)
        : null,
  };
}
