import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { User } from '../../../users/schemas/user.schema';

export type OwnerDriversDocument = HydratedDocument<OwnerDrivers>;
export type OwnerDriversLean = OwnerDrivers & { _id: Types.ObjectId };

export const DUPLICATE_DRIVERS_MESSAGE = 'drivers must not contain duplicates';
export const OWNER_IN_DRIVERS_MESSAGE =
  'owner cannot be one of their own drivers';

/**
 * String id of an ObjectId or populated user. Never throws, so validators
 * stay safe when a value failed to cast (Mongoose reports that separately).
 */
function idOf(value: unknown): string {
  if (value && typeof value === 'object' && '_id' in value) {
    return String((value as { _id: unknown })._id);
  }
  return String(value);
}

function hasUniqueIds(ids: unknown[]): boolean {
  const idStrings = ids.map(idOf);
  return new Set(idStrings).size === idStrings.length;
}

/**
 * The drivers an owner works with. One document per owner (unique index on
 * `owner`); a driver is added when they accept one of the owner's invitations.
 */
@Schema({ timestamps: true })
export class OwnerDrivers {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  owner: Types.ObjectId | User;

  @Prop({
    type: [{ type: MongooseSchema.Types.ObjectId, ref: User.name }],
    default: [],
    validate: { validator: hasUniqueIds, message: DUPLICATE_DRIVERS_MESSAGE },
  })
  drivers: (Types.ObjectId | User)[];

  createdAt: Date;
  updatedAt: Date;
}

export const OwnerDriversSchema = SchemaFactory.createForClass(OwnerDrivers);

OwnerDriversSchema.index({ owner: 1 }, { unique: true });
// Lookups of "which owners does this driver drive for".
OwnerDriversSchema.index({ drivers: 1 });

// Document validation only (create/save). Update paths ($addToSet) are
// guarded by OwnerDriversService, which rejects owner === driver first.
OwnerDriversSchema.pre('validate', function () {
  if (!this.owner || !this.drivers?.length) return;

  const ownerId = idOf(this.owner);
  if (this.drivers.some((driver) => idOf(driver) === ownerId)) {
    this.invalidate('drivers', OWNER_IN_DRIVERS_MESSAGE);
  }
});
