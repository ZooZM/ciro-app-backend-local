import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { PaymentVerification } from '../../payment-verifications/schemas/payment-verification.schema';
import { Station } from '../../stations/schemas/station.schema';
import { User } from '../../../users/schemas/user.schema';
import type { UUID } from 'crypto';
import { TransactionStatus } from '../enum/transaction-status.enum';
import { PaymentFailureReason } from '../enum/payment-failure-reason.enum';

export type CiroFuelTransactionDocument = HydratedDocument<CiroFuelTransaction>;
/** A lean row: `_id` is already declared (a UUID string). */
export type CiroFuelTransactionLean = CiroFuelTransaction;

// timestamps is required: cursor pages sort on createdAt.
@Schema({ timestamps: true })
export class CiroFuelTransaction {
  @Prop({ type: String, required: true })
  _id: UUID;

  /** For display only, in SAR. Payments use `amountHalalas`. */
  @Prop({ type: Number, required: true })
  amountPaid: number;

  /** What the owner is charged, in integer halalas (1 SAR = 100). */
  @Prop({
    type: Number,
    required: true,
    min: 1,
    validate: {
      validator: Number.isSafeInteger,
      message: 'amountHalalas must be an integer',
    },
  })
  amountHalalas: number;

  @Prop({ type: Number, required: true })
  amountRefueled: number;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Station.name,
    required: true,
  })
  station: Station | Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Car.name,
    required: true,
  })
  car: Car | Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: User.name,
    required: true,
  })
  driver: User | Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: User.name,
    required: true,
  })
  owner: User | Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: PaymentVerification.name,
    required: true,
  })
  paymentVerification: PaymentVerification | Types.ObjectId;

  @Prop({ type: String, enum: FuelTypes, required: true })
  fuelType: FuelTypes;

  @Prop({
    type: String,
    enum: TransactionStatus,
    required: true,
    default: TransactionStatus.PENDING,
  })
  status: TransactionStatus;

  @Prop({ type: Date })
  paymentProcessingStartedAt?: Date;

  @Prop({ type: Number, default: 0 })
  paymentAttempt: number;

  @Prop({ type: Date })
  transferSucceededAt?: Date;

  @Prop({ type: String })
  transferProviderReference?: string;

  /** Set with status FAILED. */
  @Prop({ type: String, enum: PaymentFailureReason })
  failureReason?: PaymentFailureReason;

  createdAt: Date;
  updatedAt: Date;
}

export const CiroFuelTransactionSchema =
  SchemaFactory.createForClass(CiroFuelTransaction);

// Paginated owner / driver lists, newest first. They replace `owner_1`,
// `driver_1` and the unused `car_1`; autoIndex never drops old indexes, so
// those are dropped by hand.
CiroFuelTransactionSchema.index({ owner: 1, createdAt: -1, _id: -1 });
CiroFuelTransactionSchema.index({ driver: 1, createdAt: -1, _id: -1 });
CiroFuelTransactionSchema.index({ paymentVerification: 1 }, { unique: true });
CiroFuelTransactionSchema.index({ status: 1, paymentProcessingStartedAt: 1 });
