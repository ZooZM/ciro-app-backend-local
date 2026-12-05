import { Types } from 'mongoose';

type IdReference = Types.ObjectId | string | { _id?: Types.ObjectId | string };

export function toIdString(value: IdReference): string {
  if (typeof value === 'string') return value;
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (value._id) return toIdString(value._id);
  throw new TypeError('Expected an ObjectId reference');
}
