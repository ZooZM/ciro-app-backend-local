import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { User } from '../../../users/schemas/user.schema';

export type CarOwnershipDocument = HydratedDocument<CarOwnership>;
export type CarOwnershipLean = CarOwnership & { _id: Types.ObjectId };

/** Category of the ownership created with a car or by a transfer. */
export const DEFAULT_OWNERSHIP_CATEGORY = 'private';

/** `category` is free text chosen by the owner, at most this many characters. */
export const OWNERSHIP_CATEGORY_MAX_LENGTH = 50;

/** DTO `@Transform` hook: trims a string; other types go to the validators. */
export function trimCategory({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

@Schema({ timestamps: true })
export class CarOwnership {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  owner: Types.ObjectId | User;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Car.name, required: true })
  car: Types.ObjectId | Car;

  @Prop({
    type: String,
    required: true,
    trim: true,
    maxlength: OWNERSHIP_CATEGORY_MAX_LENGTH,
  })
  category: string;

  createdAt: Date;
  updatedAt: Date;
}

export const CarOwnershipSchema = SchemaFactory.createForClass(CarOwnership);

// One ownership per (owner, car). Replaces `owner_1_car_1_category_1`, which
// must be dropped by hand where it exists: autoIndex never drops.
CarOwnershipSchema.index({ owner: 1, car: 1 }, { unique: true });
// Cleanup when a car is deleted.
CarOwnershipSchema.index({ car: 1 });
// Paginated owner lists, newest first.
CarOwnershipSchema.index({ owner: 1, createdAt: -1, _id: -1 });
