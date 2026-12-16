import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, Schema as MongooseSchema, HydratedDocument } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { Station } from '../../stations/schemas/station.schema';
import { User } from '../../../users/schemas/user.schema';
import { PaymentVerificationStatus } from '../enum/payment-verification-status.enum';
import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { PaymentVerificationRejectionReason } from '../enum/payment-verification-rejection-reason.enum';
import {
  ACTIVE_PAYMENT_VERIFICATION_STATUSES,
  MANUAL_REVIEW_TEXT_MAX_LENGTH,
} from '../consts/payment-verification.constants';

export type PaymentVerificationDocument = HydratedDocument<PaymentVerification>;
export type PaymentVerificationLean = PaymentVerification & {
  createdAt: Date;
  updatedAt: Date;
};

/**
 * Manual verification: the driver could not get readings from the photos, so
 * the car owner checks the photos, enters the liters and approves or rejects.
 */
@Schema({ _id: false })
export class ManualReview {
  /** When the driver switched the session to manual verification. */
  @Prop({ type: Date, required: true })
  requestedAt: Date;

  @Prop({ type: String, trim: true, maxlength: MANUAL_REVIEW_TEXT_MAX_LENGTH })
  reason?: string;

  /** Set when the driver submits; the owner must decide before this. */
  @Prop({ type: Date })
  expiresAt?: Date;

  @Prop({ type: Date })
  decidedAt?: Date;

  /** The owner who decided (always the car owner snapshot). */
  @Prop({ type: String, trim: true })
  decidedBy?: string;

  /** Liters the owner read from the pump photo; what was charged. */
  @Prop({ type: Number, min: 0 })
  approvedLiters?: number;

  /** The owner's note, usually with a rejection. */
  @Prop({ type: String, trim: true, maxlength: MANUAL_REVIEW_TEXT_MAX_LENGTH })
  note?: string;
}

const ManualReviewSchema = SchemaFactory.createForClass(ManualReview);

// timestamps is required: session expiry is based on updatedAt (idle time)
@Schema({ timestamps: true })
export class PaymentVerification {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Car.name, required: true })
  car: Types.ObjectId | Car;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  driver: Types.ObjectId | User;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: Station.name,
    required: true,
  })
  station: Types.ObjectId | Station;

  @Prop({
    type: String,
    enum: PaymentVerificationStatus, // picks up the new EXPIRED value automatically
    default: PaymentVerificationStatus.NFC_SCANNED,
    required: true,
  })
  status?: PaymentVerificationStatus;

  // Image fields hold the bare file name in PAYMENT_VERIFICATION_UPLOAD_DIR.

  @Prop({ type: String, trim: true })
  carDashboardImageBefore?: string;

  @Prop({ type: String, trim: true })
  carDashboardImageAfter?: string;

  @Prop({ type: String, trim: true })
  pumper_image?: string;

  /** Set when maintenance deleted the image files (and cleared the fields). */
  @Prop({ type: Date })
  imagesDeletedAt?: Date;

  @Prop({ type: String, enum: FuelTypes })
  fuelType?: FuelTypes;

  @Prop({ type: Number, min: 0 })
  liters?: number;

  @Prop({ type: Number, min: 0 })
  unitPrice?: number;

  @Prop({ type: Number, min: 0 })
  totalAmount?: number;

  @Prop({ type: Number, min: 0 })
  authoritativeUnitPrice?: number;

  @Prop({ type: Number, min: 0 })
  calculatedTotalAmount?: number;

  @Prop({ type: Number, required: false, min: 0 })
  currentTankLevelLiters?: number;

  @Prop({
    type: [String],
    enum: Object.values(PaymentVerificationRejectionReason),
    default: [],
  })
  rejectionReasons: PaymentVerificationRejectionReason[];

  // B-01: readings the app extracted from the photos, kept for audit.
  @Prop({ type: Number, min: 0 })
  odometerBeforeKm?: number;

  @Prop({ type: Number, min: 0 })
  distanceToEmptyBeforeKm?: number;

  @Prop({ type: String, trim: true })
  dashboardQrValue?: string;

  @Prop({ type: Boolean })
  dashboardQrMatchesCar?: boolean;

  @Prop({ type: String })
  ocrRawBefore?: string;

  @Prop({ type: Number, min: 0 })
  odometerAfterKm?: number;

  @Prop({ type: Number, min: 0 })
  distanceToEmptyAfterKm?: number;

  @Prop({ type: String })
  ocrRawAfter?: string;

  @Prop({ type: String })
  ocrRawPump?: string;

  // Car snapshots are written at start and the station snapshot at
  // completion, so later car/station edits don't change how a decision looks.
  // Completion re-checks only the owner against the current car.

  @Prop({ type: String, enum: FuelTypes })
  carFuelTypeSnapshot?: FuelTypes;

  @Prop({ type: Number, min: 0 })
  carTankCapacitySnapshot?: number;

  @Prop({ type: String, trim: true })
  carOwnerIdSnapshot?: string;

  @Prop({ type: [String], enum: Object.values(FuelTypes) })
  stationFuelTypesSnapshot?: FuelTypes[];

  @Prop({ type: Date })
  completedAt?: Date;

  /** Present once the driver requested manual verification. */
  @Prop({ type: ManualReviewSchema })
  manualReview?: ManualReview;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PaymentVerificationSchema =
  SchemaFactory.createForClass(PaymentVerification);

// At most one open session per car. Terminal states (accepted / rejected /
// expired) are excluded, so a driver can start again after a rejection.
// Changing this filter needs the old `car_1` index dropped by hand.
PaymentVerificationSchema.index(
  { car: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ACTIVE_PAYMENT_VERIFICATION_STATUSES },
    },
  },
);
// The fuel payment sweep's look-up of recently accepted verifications.
PaymentVerificationSchema.index({ status: 1, completedAt: 1 });
// Maintenance: abandoned active sessions, and old evidence not yet deleted
// (a missing imagesDeletedAt matches `null`, so both queries use it).
PaymentVerificationSchema.index({
  status: 1,
  imagesDeletedAt: 1,
  updatedAt: 1,
});
// GET /payment-verification/me, newest first.
PaymentVerificationSchema.index({ driver: 1, createdAt: -1, _id: -1 });
// GET /payment-verification/owner/reviews, newest first.
PaymentVerificationSchema.index({
  carOwnerIdSnapshot: 1,
  status: 1,
  createdAt: -1,
  _id: -1,
});
// Expiry of manual reviews the owner did not decide in time.
PaymentVerificationSchema.index({ status: 1, 'manualReview.expiresAt': 1 });
