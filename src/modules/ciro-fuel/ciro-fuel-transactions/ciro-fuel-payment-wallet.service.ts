import { ConflictException, Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import { InsufficientBalanceError } from '../../wallet/ledger.errors';
import { LedgerEntriesRepository } from '../../wallet/repositories/ledger-entries.repository';
import {
  EntryType,
  LedgerEntryDocument,
} from '../../wallet/schemas/ledger-entry.schema';
import { WalletService } from '../../wallet/wallet.service';

export interface FuelPaymentHold {
  attempt: number;
}

export class InsufficientFuelWalletBalanceException extends ConflictException {
  constructor() {
    super('Insufficient wallet balance');
  }
}

function purchaseKey(transactionId: string, attempt: number): string {
  return `ciro-fuel-payment:${transactionId}:purchase:${attempt}`;
}

function reversalKey(transactionId: string, attempt: number): string {
  return `ciro-fuel-payment:${transactionId}:reversal:${attempt}`;
}

@Injectable()
export class CiroFuelPaymentWalletService {
  constructor(
    private readonly wallet: WalletService,
    private readonly entries: LedgerEntriesRepository,
  ) {}

  async reservePayment(
    ownerId: string,
    transactionId: string,
    amountHalalas: number,
    attempt: number,
  ): Promise<FuelPaymentHold> {
    this.validatePayment(ownerId, transactionId, amountHalalas, attempt);
    const settlementAccountId =
      await this.wallet.getSystemAccount('card_settlement');

    try {
      return await this.wallet.runInTransaction(async (session) => {
        const owner = await this.wallet.getOrCreateUserWallet(ownerId, session);

        for (let candidate = attempt; candidate > 0; candidate--) {
          const purchase = await this.entries.findByIdempotencyKey(
            purchaseKey(transactionId, candidate),
            session,
          );
          if (!purchase) continue;
          this.assertEntry(
            purchase,
            EntryType.PURCHASE,
            owner._id,
            settlementAccountId,
            amountHalalas,
          );

          const reversal = await this.entries.findByIdempotencyKey(
            reversalKey(transactionId, candidate),
            session,
          );
          if (reversal) {
            this.assertEntry(
              reversal,
              EntryType.PURCHASE_REVERSAL,
              settlementAccountId,
              owner._id,
              amountHalalas,
            );
            if (candidate === attempt) {
              throw new ConflictException(
                'Payment attempt already released its wallet hold',
              );
            }
            break;
          }
          return { attempt: candidate };
        }

        const result = await this.wallet.transfer(
          {
            type: EntryType.PURCHASE,
            fromAccountId: owner._id,
            toAccountId: settlementAccountId,
            amountHalalas,
            idempotencyKey: purchaseKey(transactionId, attempt),
            initiator: { kind: 'system' },
          },
          session,
        );
        this.assertEntry(
          result.entry,
          EntryType.PURCHASE,
          owner._id,
          settlementAccountId,
          amountHalalas,
        );
        return { attempt };
      });
    } catch (error) {
      if (error instanceof InsufficientBalanceError) {
        throw new InsufficientFuelWalletBalanceException();
      }
      throw error;
    }
  }

  async settlePayment(
    ownerId: string,
    transactionId: string,
    amountHalalas: number,
    attempt: number,
  ): Promise<void> {
    this.validatePayment(ownerId, transactionId, amountHalalas, attempt);
    const settlementAccountId =
      await this.wallet.getSystemAccount('card_settlement');

    await this.wallet.runInTransaction(async (session) => {
      const owner = await this.wallet.getOrCreateUserWallet(ownerId, session);
      const purchase = await this.entries.findByIdempotencyKey(
        purchaseKey(transactionId, attempt),
        session,
      );
      if (!purchase) {
        throw new ConflictException('Active fuel payment hold not found');
      }
      this.assertEntry(
        purchase,
        EntryType.PURCHASE,
        owner._id,
        settlementAccountId,
        amountHalalas,
      );
      if (
        await this.entries.findByIdempotencyKey(
          reversalKey(transactionId, attempt),
          session,
        )
      ) {
        throw new ConflictException('Fuel payment hold was already released');
      }
    });
  }

  async releasePayment(
    ownerId: string,
    transactionId: string,
    amountHalalas: number,
    attempt: number,
  ): Promise<void> {
    this.validatePayment(ownerId, transactionId, amountHalalas, attempt);
    const settlementAccountId =
      await this.wallet.getSystemAccount('card_settlement');

    await this.wallet.runInTransaction(async (session) => {
      const owner = await this.wallet.getOrCreateUserWallet(ownerId, session);
      const idempotencyKey = reversalKey(transactionId, attempt);
      const existingReversal = await this.entries.findByIdempotencyKey(
        idempotencyKey,
        session,
      );
      if (existingReversal) {
        this.assertEntry(
          existingReversal,
          EntryType.PURCHASE_REVERSAL,
          settlementAccountId,
          owner._id,
          amountHalalas,
        );
        return;
      }

      const purchase = await this.entries.findByIdempotencyKey(
        purchaseKey(transactionId, attempt),
        session,
      );
      if (!purchase) {
        throw new ConflictException('Active fuel payment hold not found');
      }
      this.assertEntry(
        purchase,
        EntryType.PURCHASE,
        owner._id,
        settlementAccountId,
        amountHalalas,
      );

      const result = await this.wallet.transfer(
        {
          type: EntryType.PURCHASE_REVERSAL,
          fromAccountId: settlementAccountId,
          toAccountId: owner._id,
          amountHalalas,
          idempotencyKey,
          initiator: { kind: 'system' },
        },
        session,
      );
      this.assertEntry(
        result.entry,
        EntryType.PURCHASE_REVERSAL,
        settlementAccountId,
        owner._id,
        amountHalalas,
      );
    });
  }

  private validatePayment(
    ownerId: string,
    transactionId: string,
    amountHalalas: number,
    attempt: number,
  ): void {
    if (!Types.ObjectId.isValid(ownerId)) {
      throw new ConflictException('Invalid fuel payment owner id');
    }
    if (!transactionId.trim()) {
      throw new ConflictException('Fuel transaction id is required');
    }
    if (!Number.isSafeInteger(amountHalalas) || amountHalalas <= 0) {
      throw new ConflictException(
        'Fuel payment amount must be a positive safe integer',
      );
    }
    if (!Number.isSafeInteger(attempt) || attempt <= 0) {
      throw new ConflictException('Fuel payment attempt must be positive');
    }
  }

  private assertEntry(
    entry: LedgerEntryDocument,
    type: EntryType,
    debitAccountId: Types.ObjectId,
    creditAccountId: Types.ObjectId,
    amountHalalas: number,
  ): void {
    if (
      entry.type !== type ||
      entry.amountHalalas !== amountHalalas ||
      !entry.debitAccountId.equals(debitAccountId) ||
      !entry.creditAccountId.equals(creditAccountId)
    ) {
      throw new ConflictException(
        'Fuel payment ledger entry does not match the requested operation',
      );
    }
  }
}
