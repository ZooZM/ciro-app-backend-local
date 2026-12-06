import { Types } from 'mongoose';

type IdReference = Types.ObjectId | string | { _id?: Types.ObjectId | string };

/**
 * Hex string of an id, an ObjectId or a populated document. Throws a clear
 * TypeError for null/undefined or an object without `_id`, instead of the
 * opaque "cannot read properties of null" a missing reference would cause.
 */
export function toIdString(value: IdReference | null | undefined): string {
  if (value === null || value === undefined) {
    throw new TypeError(`Expected an ObjectId reference, got ${String(value)}`);
  }
  if (typeof value === 'string') return value;
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (value._id) return toIdString(value._id);
  throw new TypeError('Expected an ObjectId reference');
}

/** Lower-cases hex ids so equal ids compare equal as strings. */
export function normalizeId(id: string): string {
  return new Types.ObjectId(id).toHexString();
}
