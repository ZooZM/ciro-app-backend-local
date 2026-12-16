import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { Car } from '../../../cars/schemas/car.schema';
import { User } from '../../../../users/schemas/user.schema';
import { CarTransferStatus } from '../enum/car-transfer-status.enum';

export type CarTransferRequestDocument = HydratedDocument<CarTransferRequest>;
export type CarTransferRequestLean = CarTransferRequest & {
  _id: Types.ObjectId;
};

/**
 * The main owner (`fromOwner`) offers the car to `toOwner`, who must accept
 * before `expiresAt`. Accepting moves `Car.owner`; see
 * `CarTransferRequestsService.acceptTransfer`.
 */
@Schema({ timestamps: true })
export class CarTransferRequest {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Car.name, required: true })
  car: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  fromOwner: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  toOwner: Types.ObjectId;

  /** Whether the car's drivers stay on it after the transfer. */
  @Prop({ type: Boolean, required: true, default: false })
  keepDrivers: boolean;

  @Prop({
    type: String,
    enum: CarTransferStatus,
    required: true,
    default: CarTransferStatus.PENDING,
  })
  status: CarTransferStatus;

  @Prop({ type: Date, required: true })
  expiresAt: Date;

  createdAt: Date;
  updatedAt: Date;
}

export const CarTransferRequestSchema =
  SchemaFactory.createForClass(CarTransferRequest);

// One open transfer per car. Also serves the car's pending-request cleanups.
CarTransferRequestSchema.index(
  { car: 1 },
  {
    unique: true,
    partialFilterExpression: { status: CarTransferStatus.PENDING },
    name: 'one_pending_transfer_per_car',
  },
);
// Paginated sent / received lists, newest first.
CarTransferRequestSchema.index({ fromOwner: 1, createdAt: -1, _id: -1 });
CarTransferRequestSchema.index({ toOwner: 1, createdAt: -1, _id: -1 });
