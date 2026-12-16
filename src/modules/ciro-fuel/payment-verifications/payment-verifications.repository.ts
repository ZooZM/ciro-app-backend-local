import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  PaymentVerification,
  PaymentVerificationDocument,
  PaymentVerificationLean,
} from './schemas/payment-verification.schema';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import {
  ACTIVE_PAYMENT_VERIFICATION_STATUSES,
  EVIDENCE_PURGE_STATUSES,
  IMAGE_FIELDS,
  IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES,
} from './consts/payment-verification.constants';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { CursorQuery, Page, paginate } from '../common/pagination';

export interface NewPaymentVerification {
  carId: Types.ObjectId;
  driverId: string;
  stationId: Types.ObjectId;
  carFuelTypeSnapshot: FuelTypes;
  carTankCapacitySnapshot: number;
  carOwnerIdSnapshot: string;
}

export type EvidenceRow = Pick<
  PaymentVerification,
  '_id' | 'carDashboardImageBefore' | 'pumper_image' | 'carDashboardImageAfter'
>;

/** `{ <image field>: 1 }` for each image field: a projection and an $unset. */
const IMAGE_FIELD_FLAGS: Record<string, 1> = Object.fromEntries(
  Object.values(IMAGE_FIELDS).map((field) => [field, 1]),
);

/**
 * Sessions that can no longer complete: driver steps idle since before
 * `idleCutoff`, and manual reviews the owner did not decide by `now`.
 */
function staleFilter(idleCutoff: Date, now: Date) {
  return [
    {
      status: { $in: IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES },
      updatedAt: { $lt: idleCutoff },
    },
    {
      status: PaymentVerificationStatus.MANUAL_REVIEW_PENDING,
      'manualReview.expiresAt': { $lte: now },
    },
  ];
}

/** Fields an owner's decision sets; dotted keys reach into `manualReview`. */
export type ManualReviewDecision = Partial<PaymentVerification> &
  Record<`manualReview.${string}`, unknown>;

@Injectable()
export class PaymentVerificationsRepository {
  constructor(
    @InjectModel(PaymentVerification.name)
    private readonly paymentVerificationModel: Model<PaymentVerificationDocument>,
  ) {}

  async create(
    input: NewPaymentVerification,
  ): Promise<PaymentVerificationDocument> {
    return this.paymentVerificationModel.create({
      car: input.carId,
      driver: new Types.ObjectId(input.driverId),
      station: input.stationId,
      carFuelTypeSnapshot: input.carFuelTypeSnapshot,
      carTankCapacitySnapshot: input.carTankCapacitySnapshot,
      carOwnerIdSnapshot: input.carOwnerIdSnapshot,
    });
  }

  /** Marks the car's stale open sessions as expired so they free the unique slot. */
  async expireStaleForCar(
    carId: Types.ObjectId,
    idleCutoff: Date,
    now: Date,
  ): Promise<void> {
    await this.paymentVerificationModel
      .updateMany(
        { car: carId, $or: staleFilter(idleCutoff, now) },
        { $set: { status: PaymentVerificationStatus.EXPIRED } },
      )
      .exec();
  }

  /** The driver's newest open session that has not idled past the TTL. */
  findActiveForDriver(
    driverId: string,
    notIdleSince: Date,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOne({
        driver: driverId,
        status: { $in: ACTIVE_PAYMENT_VERIFICATION_STATUSES },
        updatedAt: { $gte: notIdleSince },
      })
      .sort({ updatedAt: -1 })
      .exec();
  }

  /** Every car's stale open sessions, as EXPIRED. Returns how many. */
  async expireAllStale(idleCutoff: Date, now: Date): Promise<number> {
    const result = await this.paymentVerificationModel
      .updateMany(
        { imagesDeletedAt: null, $or: staleFilter(idleCutoff, now) },
        { $set: { status: PaymentVerificationStatus.EXPIRED } },
      )
      .exec();
    return result.modifiedCount;
  }

  /** Expired or rejected sessions idle since before `before`, evidence kept. */
  findWithEvidenceToPurge(before: Date, limit: number): Promise<EvidenceRow[]> {
    return this.paymentVerificationModel
      .find(
        {
          status: { $in: EVIDENCE_PURGE_STATUSES },
          imagesDeletedAt: null,
          updatedAt: { $lt: before },
        },
        { _id: 1, ...IMAGE_FIELD_FLAGS },
      )
      .sort({ updatedAt: 1 })
      .limit(limit)
      .lean<EvidenceRow[]>()
      .exec();
  }

  /** Clears the image fields after their files were deleted. */
  async markImagesDeleted(ids: Types.ObjectId[]): Promise<void> {
    if (ids.length === 0) return;
    await this.paymentVerificationModel
      .updateMany(
        { _id: { $in: ids } },
        {
          $set: { imagesDeletedAt: new Date() },
          $unset: IMAGE_FIELD_FLAGS,
        },
      )
      .exec();
  }

  findByIdForDriver(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOne({ _id: id, driver: driverId })
      .exec();
  }

  /** A session the user drove, or one of a car they owned at its start. */
  findByIdForParticipant(
    id: string,
    userId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOne({
        _id: id,
        $or: [
          { driver: new Types.ObjectId(userId) },
          { carOwnerIdSnapshot: userId },
        ],
      })
      .exec();
  }

  /** A manual-verification session of a car the owner owned at its start. */
  findManualReviewForOwner(
    id: string,
    ownerId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOne({
        _id: id,
        carOwnerIdSnapshot: ownerId,
        manualReview: { $exists: true },
      })
      .exec();
  }

  /** The owner's manual reviews still open at `now`, newest first. */
  findPendingReviewPageForOwner(
    ownerId: string,
    query: CursorQuery,
    now: Date,
  ): Promise<Page<PaymentVerificationLean>> {
    return paginate<PaymentVerificationDocument, PaymentVerificationLean>(
      this.paymentVerificationModel,
      {
        carOwnerIdSnapshot: ownerId,
        status: PaymentVerificationStatus.MANUAL_REVIEW_PENDING,
        'manualReview.expiresAt': { $gt: now },
      },
      query,
    );
  }

  /**
   * Switches an open, not idle session to manual verification. Null if it is
   * not the driver's, not at a driver step, idle too long or already manual.
   */
  markManualReviewRequested(
    id: string,
    driverId: string,
    reason: string | undefined,
    notIdleSince: Date,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOneAndUpdate(
        {
          _id: id,
          driver: driverId,
          status: { $in: IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES },
          updatedAt: { $gte: notIdleSince },
          manualReview: { $exists: false },
        },
        {
          $set: {
            manualReview: {
              requestedAt: new Date(),
              ...(reason ? { reason } : {}),
            },
          },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
  }

  /** Hands a finished manual session to the owner, who must decide by `expiresAt`. */
  submitForManualReview(
    id: string,
    driverId: string,
    expiresAt: Date,
    notIdleSince: Date,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOneAndUpdate(
        {
          _id: id,
          driver: driverId,
          status: PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
          updatedAt: { $gte: notIdleSince },
          manualReview: { $exists: true },
        },
        {
          $set: {
            status: PaymentVerificationStatus.MANUAL_REVIEW_PENDING,
            'manualReview.expiresAt': expiresAt,
          },
        },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
  }

  /** Applies the owner's decision while the review is still open at `now`. */
  decideManualReview(
    id: string,
    ownerId: string,
    now: Date,
    decision: ManualReviewDecision,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOneAndUpdate(
        {
          _id: id,
          carOwnerIdSnapshot: ownerId,
          status: PaymentVerificationStatus.MANUAL_REVIEW_PENDING,
          'manualReview.expiresAt': { $gt: now },
        },
        { $set: decision },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
  }

  /** Ends a pending manual review that can no longer be approved. */
  async expireManualReview(id: string): Promise<void> {
    await this.paymentVerificationModel
      .updateOne(
        { _id: id, status: PaymentVerificationStatus.MANUAL_REVIEW_PENDING },
        { $set: { status: PaymentVerificationStatus.EXPIRED } },
      )
      .exec();
  }

  /** The driver's sessions, newest first. */
  findPageForDriver(
    driverId: string,
    query: CursorQuery,
  ): Promise<Page<PaymentVerificationLean>> {
    return paginate<PaymentVerificationDocument, PaymentVerificationLean>(
      this.paymentVerificationModel,
      { driver: new Types.ObjectId(driverId) },
      query,
    );
  }

  /**
   * Atomic transition: only applies if the session is at the expected status
   * and has not been idle longer than the allowed window.
   */
  updateForDriverAtStatus(
    id: string,
    driverId: string,
    expectedStatus: PaymentVerificationStatus,
    changes: Partial<PaymentVerification>,
    notIdleSince: Date,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOneAndUpdate(
        {
          _id: id,
          driver: driverId,
          status: expectedStatus,
          updatedAt: { $gte: notIdleSince },
        },
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
  }

  /**
   * B-14: atomically moves the driver's open session to canceled. Returns null
   * when it is not the driver's or is no longer open.
   */
  cancelOpenForDriver(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOneAndUpdate(
        {
          _id: id,
          driver: driverId,
          status: { $in: ACTIVE_PAYMENT_VERIFICATION_STATUSES },
        },
        { $set: { status: PaymentVerificationStatus.CANCELED } },
        { returnDocument: 'after' },
      )
      .exec();
  }
}
