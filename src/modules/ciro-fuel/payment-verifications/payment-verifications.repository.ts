import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  PaymentVerification,
  PaymentVerificationDocument,
} from './schemas/payment-verification.schema';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import { ACTIVE_PAYMENT_VERIFICATION_STATUSES } from './consts/payment-verification.constants';

@Injectable()
export class PaymentVerificationsRepository {
  constructor(
    @InjectModel(PaymentVerification.name)
    private readonly paymentVerificationModel: Model<PaymentVerificationDocument>,
  ) {}

  async create(
    carId: Types.ObjectId,
    driverId: string,
    stationId: Types.ObjectId,
  ): Promise<PaymentVerificationDocument> {
    return this.paymentVerificationModel.create({
      car: carId,
      driver: new Types.ObjectId(driverId),
      station: stationId,
    });
  }

  /** Marks the car's idle open sessions as expired so they free the unique slot. */
  async expireStaleForCar(carId: Types.ObjectId, cutoff: Date): Promise<void> {
    await this.paymentVerificationModel
      .updateMany(
        {
          car: carId,
          status: { $in: ACTIVE_PAYMENT_VERIFICATION_STATUSES },
          updatedAt: { $lt: cutoff },
        },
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

  findByIdForDriver(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOne({ _id: id, driver: driverId })
      .exec();
  }

  /** B-16: the driver, or the owner of the car at the time of the session. */
  findByIdForDriverOrOwner(
    id: string,
    userId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationModel
      .findOne({
        _id: id,
        $or: [{ driver: userId }, { carOwnerIdSnapshot: userId }],
      })
      .exec();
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
