import { Model } from 'mongoose';
import { CiroFuelTransactionsRepository } from './ciro-fuel-transactions.repository';
import { TransactionStatus } from './enum/transaction-status.enum';
import { PaymentFailureReason } from './enum/payment-failure-reason.enum';
import type { CiroFuelTransactionDocument } from './schemas/ciro-fuel-transaction.schema';
import type { PaymentVerificationDocument } from '../payment-verifications/schemas/payment-verification.schema';

const transactionId = 'c0a80123-4567-489a-9abc-123456789012';

interface StoredTransaction {
  _id: string;
  status: TransactionStatus;
  paymentAttempt: number;
}

/**
 * One stored transaction; findOneAndUpdate matches on the fields a fenced
 * transition filters by (_id, status, paymentAttempt) and returns null
 * otherwise, like MongoDB.
 */
function fakeTransactionsModel(stored: StoredTransaction) {
  const findOneAndUpdate = jest.fn(
    (filter: Partial<StoredTransaction>, update: Record<string, unknown>) => {
      const matches = (Object.keys(filter) as (keyof StoredTransaction)[])
        .filter((key) => ['_id', 'status', 'paymentAttempt'].includes(key))
        .every((key) => filter[key] === stored[key]);
      const result = matches ? { ...stored, update } : null;
      return {
        lean: () => ({ exec: () => Promise.resolve(result) }),
      };
    },
  );
  return {
    model: {
      findOneAndUpdate,
    } as unknown as Model<CiroFuelTransactionDocument>,
    findOneAndUpdate,
  };
}

describe('CiroFuelTransactionsRepository', () => {
  const processing: StoredTransaction = {
    _id: transactionId,
    status: TransactionStatus.PROCESSING,
    paymentAttempt: 3,
  };

  function repositoryWith(stored: StoredTransaction) {
    const fake = fakeTransactionsModel(stored);
    const repository = new CiroFuelTransactionsRepository(
      fake.model,
      {} as Model<PaymentVerificationDocument>,
    );
    return { repository, findOneAndUpdate: fake.findOneAndUpdate };
  }

  describe('fenced transitions', () => {
    type Run = (
      repository: CiroFuelTransactionsRepository,
      attempt: number,
    ) => Promise<unknown>;
    const transitions: [string, Run][] = [
      [
        'markTransferSucceeded',
        (r, a) => r.markTransferSucceeded(transactionId, a, 'ref'),
      ],
      [
        'markPaymentCompleted',
        (r, a) => r.markPaymentCompleted(transactionId, a),
      ],
      [
        'markPaymentFailed',
        (r, a) =>
          r.markPaymentFailed(
            transactionId,
            a,
            PaymentFailureReason.MAX_ATTEMPTS,
          ),
      ],
      [
        'returnPaymentToPending',
        (r, a) => r.returnPaymentToPending(transactionId, a),
      ],
    ];

    it.each(transitions)(
      '%s filters on the claimed attempt',
      async (_name, run) => {
        const { repository, findOneAndUpdate } = repositoryWith(processing);

        await expect(run(repository, 3)).resolves.not.toBeNull();
        expect(findOneAndUpdate).toHaveBeenCalledWith(
          {
            _id: transactionId,
            status: TransactionStatus.PROCESSING,
            paymentAttempt: 3,
          },
          expect.any(Object),
          expect.objectContaining({ returnDocument: 'after' }),
        );
      },
    );

    it.each(transitions)(
      '%s returns null for a stale attempt',
      async (_name, run) => {
        const { repository } = repositoryWith(processing);

        await expect(run(repository, 2)).resolves.toBeNull();
      },
    );

    it.each(transitions)(
      '%s returns null once the transaction left PROCESSING',
      async (_name, run) => {
        const { repository } = repositoryWith({
          ...processing,
          status: TransactionStatus.COMPLETED,
        });

        await expect(run(repository, 3)).resolves.toBeNull();
      },
    );
  });

  it('records the failure reason', async () => {
    const { repository, findOneAndUpdate } = repositoryWith(processing);

    await repository.markPaymentFailed(
      transactionId,
      3,
      PaymentFailureReason.WALLET_FROZEN,
    );

    expect(findOneAndUpdate.mock.calls[0][1]).toEqual({
      $set: {
        status: TransactionStatus.FAILED,
        failureReason: PaymentFailureReason.WALLET_FROZEN,
      },
      $unset: { paymentProcessingStartedAt: 1 },
    });
  });

  it('claims pending work or an expired lease and starts a new attempt', async () => {
    const { repository, findOneAndUpdate } = repositoryWith(processing);
    const staleBefore = new Date('2026-01-01T00:00:00.000Z');

    await repository.claimForPayment(transactionId, staleBefore);

    const [filter, update] = findOneAndUpdate.mock.calls[0];
    expect(filter).toEqual({
      _id: transactionId,
      $or: [
        { status: TransactionStatus.PENDING },
        {
          status: TransactionStatus.PROCESSING,
          paymentProcessingStartedAt: { $lt: staleBefore },
        },
        {
          status: TransactionStatus.PROCESSING,
          paymentProcessingStartedAt: { $exists: false },
        },
      ],
    });
    expect(update).toEqual({
      $set: {
        status: TransactionStatus.PROCESSING,
        paymentProcessingStartedAt: expect.any(Date),
      },
      $inc: { paymentAttempt: 1 },
    });
  });
});
