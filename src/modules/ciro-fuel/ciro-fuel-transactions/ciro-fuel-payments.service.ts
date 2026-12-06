import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { toCents } from '../payment-verifications/utils/money.util';
import { CiroFuelTransactionsRepository } from './ciro-fuel-transactions.repository';
import {
  CiroFuelPaymentWalletService,
  InsufficientFuelWalletBalanceException,
} from './ciro-fuel-payment-wallet.service';
import { CIRO_FUEL_TRANSFER_PROVIDER } from './payment-transfer.provider';
import type { CiroFuelTransferProvider } from './payment-transfer.provider';
import { PaymentFailureReason } from './enum/payment-failure-reason.enum';
import { CIRO_FUEL_PAYMENT_PROCESSING_LEASE_MS } from './ciro-fuel-payment.constants';
import { FuelNotificationsService } from './fuel-notifications.service';

function referenceId(value: unknown): string {
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (
    value &&
    typeof value === 'object' &&
    '_id' in value &&
    value._id instanceof Types.ObjectId
  ) {
    return value._id.toHexString();
  }
  throw new TypeError('Expected a user ObjectId reference');
}

@Injectable()
export class CiroFuelPaymentsService {
  private readonly logger = new Logger(CiroFuelPaymentsService.name);

  constructor(
    private readonly ciroFuelransactionsRepository: CiroFuelTransactionsRepository,
    private readonly paymentWallet: CiroFuelPaymentWalletService,
    @Inject(CIRO_FUEL_TRANSFER_PROVIDER)
    private readonly transferProvider: CiroFuelTransferProvider,
    private readonly notifications: FuelNotificationsService,
  ) {}

  /**
   * Claims an eligible transaction, reserves the owner's funds, and performs
   * the transfer before settling the reservation. Failures are either marked
   * terminal or returned to pending so the queue can retry safely.
   */
  async processPendingTransaction(transactionId: string): Promise<void> {
    const transaction =
      await this.ciroFuelransactionsRepository.claimForPayment(
        transactionId,
        new Date(Date.now() - CIRO_FUEL_PAYMENT_PROCESSING_LEASE_MS),
      );
    // Duplicate jobs are expected; only an eligible transaction is processed.
    if (!transaction) return;

    // Wallets and the transfer provider use integer minor currency units.
    const amountMinor = toCents(transaction.amountPaid);
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      const failed = await this.ciroFuelransactionsRepository.markPaymentFailed(
        transactionId,
        PaymentFailureReason.TRANSFER_ERROR,
      );
      if (failed) await this.notifications.paymentFailed(failed);
      this.logger.error(
        `Transaction ${transactionId} has an invalid payment amount`,
      );
      return;
    }

    // The wallet is charged to the car owner, who can differ from the driver.
    const ownerId = referenceId(transaction.owner);
    let hold: { attempt: number };
    try {
      hold = await this.paymentWallet.reservePayment(
        ownerId,
        transactionId,
        amountMinor,
        transaction.paymentAttempt,
      );
    } catch (error) {
      if (error instanceof InsufficientFuelWalletBalanceException) {
        // Insufficient funds is a terminal business outcome, not a retryable error.
        const failed =
          await this.ciroFuelransactionsRepository.markPaymentFailed(
            transactionId,
            PaymentFailureReason.INSUFFICIENT_BALANCE,
          );
        if (failed) await this.notifications.paymentFailed(failed);
        return;
      }
      // Let BullMQ retry unexpected failures after making the transaction claimable.
      await this.ciroFuelransactionsRepository.returnPaymentToPending(
        transactionId,
      );
      throw error;
    }

    // A recorded success lets retries continue to wallet settlement without
    // repeating the external transfer. The ledger debit has already posted
    // against the clearing account, so settlement verifies the active hold.
    if (!transaction.transferSucceededAt) {
      let transfer: Awaited<ReturnType<CiroFuelTransferProvider['transfer']>>;
      try {
        transfer = await this.transferProvider.transfer({
          sourceCardReference: 'bank_card1',
          destinationCardReference: 'bank_card2',
          amountMinor,
          currency: 'SAR',
          idempotencyKey: transactionId,
        });
      } catch (error) {
        await this.paymentWallet.releasePayment(
          ownerId,
          transactionId,
          amountMinor,
          hold.attempt,
        );
        await this.ciroFuelransactionsRepository.returnPaymentToPending(
          transactionId,
        );
        throw error;
      }

      // Persist transfer success before settlement so a later retry can skip
      // the transfer and finish settling the already-reserved funds.
      const marked =
        await this.ciroFuelransactionsRepository.markTransferSucceeded(
          transactionId,
          transfer.providerReference,
        );
      if (!marked) {
        await this.ciroFuelransactionsRepository.returnPaymentToPending(
          transactionId,
        );
        throw new ConflictException(
          'Transaction changed while recording transfer success',
        );
      }
    }

    await this.paymentWallet.settlePayment(
      ownerId,
      transactionId,
      amountMinor,
      hold.attempt,
    );
    await this.markCompleted(transactionId);
  }

  private async markCompleted(transactionId: string): Promise<void> {
    const completed =
      await this.ciroFuelransactionsRepository.markPaymentCompleted(
        transactionId,
      );
    if (!completed) {
      throw new ConflictException(
        'Transaction changed while recording payment completion',
      );
    }
    await this.notifications.paymentCompleted(completed);
  }
}
