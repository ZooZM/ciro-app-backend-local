import { Types } from 'mongoose';
import { PaymentFailureReason } from './enum/payment-failure-reason.enum';
import { FuelNotificationsService } from './fuel-notifications.service';
import type { PushMessage } from '../../notifications/push.service';

describe('FuelNotificationsService (B-11)', () => {
  const ownerId = new Types.ObjectId();
  const driverId = new Types.ObjectId();
  const carId = new Types.ObjectId();
  const verificationId = new Types.ObjectId();
  const stationId = new Types.ObjectId();

  let push: { sendToUser: jest.Mock };
  let cars: { findById: jest.Mock };
  let users: { findById: jest.Mock };
  let service: FuelNotificationsService;

  const tx = (over: Record<string, unknown> = {}) => ({
    _id: 'tx-1',
    car: carId,
    driver: driverId,
    owner: ownerId,
    paymentVerification: verificationId,
    amountPaid: 89.82,
    amountRefueled: 41.2,
    ...over,
  });

  const sent = (): [string, PushMessage] =>
    push.sendToUser.mock.calls[0] as [string, PushMessage];

  beforeEach(() => {
    push = { sendToUser: jest.fn().mockResolvedValue(undefined) };
    cars = {
      findById: jest
        .fn()
        .mockResolvedValue({ brand: 'Toyota', model: 'Camry', owner: ownerId }),
    };
    users = { findById: jest.fn().mockResolvedValue({ name: 'Sara' }) };
    service = new FuelNotificationsService(
      push as never,
      cars as never,
      users as never,
    );
  });

  describe('payment completed', () => {
    it("tells the owner about a driver's fueling", async () => {
      await service.paymentCompleted(tx());
      const [to, message] = sent();
      expect(to).toBe(ownerId.toHexString());
      expect(message.type).toBe('fuel.payment_completed');
      expect(message.data).toEqual({
        transactionId: 'tx-1',
        verificationId: verificationId.toHexString(),
        carId: carId.toHexString(),
        driverId: driverId.toHexString(),
        litersMl: 41200,
        amountHalalas: 8982,
      });
      expect(message.render('en')).toEqual({
        title: 'Fuel paid',
        body: 'Sara fueled Toyota Camry · 41.2 L · SAR 89.82',
      });
      expect(message.render('ar').title).toBe('تم دفع الوقود');
    });

    it("stays silent for the owner's own fueling", async () => {
      await service.paymentCompleted(tx({ driver: ownerId }));
      expect(push.sendToUser).not.toHaveBeenCalled();
    });

    it('never throws when the push fails', async () => {
      push.sendToUser.mockRejectedValue(new Error('fcm down'));
      await expect(service.paymentCompleted(tx())).resolves.toBeUndefined();
    });

    it('falls back to neutral names when lookups fail', async () => {
      cars.findById.mockRejectedValue(new Error('x'));
      users.findById.mockRejectedValue(new Error('x'));
      await service.paymentCompleted(tx());
      expect(sent()[1].render('en').body).toContain('A driver fueled your car');
    });
  });

  describe('payment failed', () => {
    it("tells the owner a driver's payment failed", async () => {
      await service.paymentFailed(
        tx({ failureReason: PaymentFailureReason.LEDGER_REJECTED }),
      );
      const [, message] = sent();
      expect(message.type).toBe('fuel.payment_failed');
      expect(message.data?.failureReason).toBe('LEDGER_REJECTED');
      expect(message.render('en').title).toBe('Fuel payment failed');
    });

    it('tells the owner to top up for an insufficient balance', async () => {
      await service.paymentFailed(
        tx({ failureReason: PaymentFailureReason.INSUFFICIENT_BALANCE }),
      );
      expect(sent()[1].render('en')).toEqual({
        title: 'Top up your Ciro wallet',
        body: "A fueling of Toyota Camry couldn't be paid",
      });
    });

    it('still tells the owner for their own fueling when the balance is short', async () => {
      await service.paymentFailed(
        tx({
          driver: ownerId,
          failureReason: PaymentFailureReason.INSUFFICIENT_BALANCE,
        }),
      );
      expect(push.sendToUser).toHaveBeenCalledTimes(1);
    });

    it("stays silent for the owner's own fueling otherwise", async () => {
      await service.paymentFailed(
        tx({
          driver: ownerId,
          failureReason: PaymentFailureReason.LEDGER_REJECTED,
        }),
      );
      expect(push.sendToUser).not.toHaveBeenCalled();
    });
  });

  describe('session rejected', () => {
    const session = (over: Record<string, unknown> = {}) => ({
      _id: verificationId,
      car: carId,
      driver: driverId,
      station: stationId,
      rejectionReasons: ['unit-price-mismatch', 'total-amount-mismatch'],
      ...over,
    });

    it('sends every reason in data and the first in the text', async () => {
      await service.sessionRejected(session());
      const [to, message] = sent();
      expect(to).toBe(ownerId.toHexString());
      expect(message.type).toBe('fuel.session_rejected');
      expect(message.data).toEqual({
        verificationId: verificationId.toHexString(),
        carId: carId.toHexString(),
        driverId: driverId.toHexString(),
        stationId: stationId.toHexString(),
        reasons: 'unit-price-mismatch,total-amount-mismatch',
      });
      expect(message.render('en')).toEqual({
        title: 'Fueling rejected',
        body: 'Sara · Toyota Camry: Price per liter does not match',
      });
      expect(message.render('ar').title).toBe('تم رفض التزويد');
    });

    it("stays silent for the owner's own session", async () => {
      await service.sessionRejected(session({ driver: ownerId }));
      expect(push.sendToUser).not.toHaveBeenCalled();
    });
  });

  it('never puts a balance in any text', async () => {
    await service.paymentFailed(
      tx({ failureReason: PaymentFailureReason.INSUFFICIENT_BALANCE }),
    );
    const { title, body } = sent()[1].render('en');
    expect(`${title} ${body}`).not.toMatch(/balance of|SAR \d/);
  });
});
