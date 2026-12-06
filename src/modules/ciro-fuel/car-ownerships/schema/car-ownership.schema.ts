import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { User } from '../../../users/schemas/user.schema';

export type CarOwnershipDocument = HydratedDocument<CarOwnership>;
export type CarOwnershipLean = CarOwnership & { _id: Types.ObjectId };

/** Category given to the ownership created together with a car. */
export const DEFAULT_OWNERSHIP_CATEGORY = 'private';

@Schema({ timestamps: true })
export class CarOwnership {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  owner: Types.ObjectId | User;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Car.name, required: true })
  car: Types.ObjectId | Car;

  @Prop({ type: String, required: true, trim: true })
  category: string;

  createdAt: Date;
  updatedAt: Date;
}

export const CarOwnershipSchema = SchemaFactory.createForClass(CarOwnership);

CarOwnershipSchema.index({ owner: 1, car: 1, category: 1 }, { unique: true });
// Cleanup when a car is deleted.
CarOwnershipSchema.index({ car: 1 });
