import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { VehicleCategory } from '../enum/vehicle-category.enum';
import { User } from '../../../users/schemas/user.schema';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { OwnershipCategory } from '../enum/ownership-category.enum';

export type CarDocument = HydratedDocument<Car>;
export type CarLean = Car & { _id: Types.ObjectId };

@Schema({ timestamps: true })
export class Car {
  _id: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  model: string;

  @Prop({ type: String, required: true, trim: true })
  brand: string;

  @Prop({
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    // A partial update can reach the setter with undefined.
    set: (v: string) => (typeof v === 'string' ? v.replace(/\s+/g, '') : v),
  })
  licensePlate: string;

  @Prop({ type: String, enum: VehicleCategory, required: true })
  vehicleCategory: VehicleCategory;

  @Prop({ type: String, enum: FuelTypes, required: true })
  fuelType: FuelTypes;

  @Prop({ type: Number, required: true, min: 0 })
  lifeTimeKilometers: number;

  // Letters and digits folded to one spelling; the unique key for a plate (B-18).
  @Prop({ type: String, required: false, trim: true })
  plateKey?: string;

  @Prop({ type: Number, required: true, min: 1 })
  tankCapacity: number;

  @Prop({
    type: String,
    enum: OwnershipCategory,
    required: true,
    default: OwnershipCategory.PRIVATE,
  })
  ownershipCategory: OwnershipCategory;

  // Soft delete: the car stays for history (FR-043).
  @Prop({ type: Date, required: false })
  deletedAt?: Date;

  @Prop({ type: String, required: true, trim: true })
  image: string;

  @Prop({ type: Boolean, required: true, default: true })
  isActive: boolean;

  @Prop({
    type: [{ type: MongooseSchema.Types.ObjectId, ref: User.name }],
    default: [],
  })
  drivers?: (Types.ObjectId | User)[];

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: User.name,
    required: true,
  })
  owner: Types.ObjectId | User;

  @Prop({ type: Boolean, required: true, default: false })
  isGpsEnabled: boolean;

  @Prop({
    type: String,
    required: false,
    trim: true,
    unique: true,
    sparse: true,
  })
  gpsId?: string;

  @Prop({
    type: String,
    required: false,
    trim: true,
    unique: true,
    sparse: true,
  })
  nfcId?: string;

  @Prop({
    type: String,
    required: false,
    trim: true,
    unique: true,
    sparse: true,
  })
  qrCode?: string;

  createdAt: Date;
  updatedAt: Date;
}

export const CarSchema = SchemaFactory.createForClass(Car);

CarSchema.index({ owner: 1 });
CarSchema.index({ plateKey: 1 }, { unique: true, sparse: true });
CarSchema.index({ nfcId: 1, isActive: 1 });
