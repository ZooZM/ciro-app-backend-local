import { Injectable, Logger } from '@nestjs/common';
import { PushService } from '../../notifications/push.service';
import { UsersService } from '../../users/users.service';
import { CarsService } from '../cars/cars.service';
import { toIdString } from '../mapper.utils';
import { PaymentFailureReason } from './enum/payment-failure-reason.enum';
import { toCents } from '../payment-verifications/utils/money.util';
import {
  paymentCompleted,
  paymentFailed,
  sessionRejected,
} from './fuel-notifications.templates';

interface TransactionLike {
  _id: unknown;
  car: unknown;
  driver: unknown;
  owner: unknown;
  paymentVerification: unknown;
  amountPaid: number;
  amountRefueled: number;
  failureReason?: string;
}

interface RejectedSessionLike {
  _id: unknown;
  car: unknown;
  driver: unknown;
  station: unknown;
  rejectionReasons?: string[];
}

/**
 * 027 (contracts/push-notifications.md §1): fuel pushes to the car owner.
 * Owners are never told about their own fuelings, except an insufficient
 * balance. Drivers get none. Every method logs and swallows its errors: a
 * failed push must never fail a payment or a session.
 */
@Injectable()
export class FuelNotificationsService {
  private readonly logger = new Logger(FuelNotificationsService.name);

  constructor(
    private readonly push: PushService,
    private readonly cars: CarsService,
    private readonly users: UsersService,
  ) {}

  async paymentCompleted(tx: TransactionLike): Promise<void> {
    await this.safely('fuel.payment_completed', async () => {
      const ownerId = toIdString(tx.owner as never);
      const driverId = toIdString(tx.driver as never);
      if (ownerId === driverId) return;
      const carId = toIdString(tx.car as never);
      const names = await this.names(carId, driverId);
      const litersMl = Math.round(tx.amountRefueled * 1000);
      const amountHalalas = toCents(tx.amountPaid);
      await this.push.sendToUser(ownerId, {
        type: 'fuel.payment_completed',
        data: {
          transactionId: String(tx._id),
          verificationId: toIdString(tx.paymentVerification as never),
          carId,
          driverId,
          litersMl,
          amountHalalas,
        },
        render: (locale) =>
          paymentCompleted({ ...names, litersMl, amountHalalas }, locale),
        threadId: `fuel-${carId}`,
        androidChannelId: 'fuel',
      });
    });
  }

  async paymentFailed(tx: TransactionLike): Promise<void> {
    await this.safely('fuel.payment_failed', async () => {
      const ownerId = toIdString(tx.owner as never);
      const driverId = toIdString(tx.driver as never);
      const insufficientBalance =
        tx.failureReason === PaymentFailureReason.INSUFFICIENT_BALANCE;
      if (ownerId === driverId && !insufficientBalance) return;
      const carId = toIdString(tx.car as never);
      const names = await this.names(carId, driverId);
      await this.push.sendToUser(ownerId, {
        type: 'fuel.payment_failed',
        data: {
          transactionId: String(tx._id),
          verificationId: toIdString(tx.paymentVerification as never),
          carId,
          driverId,
          failureReason: tx.failureReason,
        },
        render: (locale) =>
          paymentFailed({ ...names, insufficientBalance }, locale),
        threadId: `fuel-${carId}`,
        androidChannelId: 'fuel',
      });
    });
  }

  async sessionRejected(session: RejectedSessionLike): Promise<void> {
    await this.safely('fuel.session_rejected', async () => {
      const driverId = toIdString(session.driver as never);
      const carId = toIdString(session.car as never);
      const car = await this.cars.findById(carId);
      const ownerId = toIdString(car.owner as never);
      if (ownerId === driverId) return;
      const reasons = session.rejectionReasons ?? [];
      const names = await this.names(carId, driverId);
      await this.push.sendToUser(ownerId, {
        type: 'fuel.session_rejected',
        data: {
          verificationId: String(session._id),
          carId,
          driverId,
          stationId: toIdString(session.station as never),
          reasons: reasons.join(','),
        },
        render: (locale) =>
          sessionRejected({ ...names, firstReason: reasons[0] ?? '' }, locale),
        threadId: `fuel-${carId}`,
        androidChannelId: 'fuel',
      });
    });
  }

  private async names(
    carId: string,
    driverId: string,
  ): Promise<{ driverName: string; carName: string }> {
    const [car, driver] = await Promise.all([
      this.cars.findById(carId).catch(() => null),
      this.users.findById(driverId).catch(() => null),
    ]);
    const carName = car ? `${car.brand} ${car.model}`.trim() : 'your car';
    return { driverName: driver?.name?.trim() || 'A driver', carName };
  }

  private async safely(type: string, send: () => Promise<void>) {
    try {
      await send();
    } catch (err) {
      this.logger.warn(`${type} push failed: ${(err as Error).message}`);
    }
  }
}
