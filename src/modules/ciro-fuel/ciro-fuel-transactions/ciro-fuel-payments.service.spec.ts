import { PaymentFailureReason } from './enum/payment-failure-reason.enum';
import { Types } from 'mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { CiroFuelTransactionsRepository } from './ciro-fuel-transactions.repository';
import { CiroFuelPaymentsService } from './ciro-fuel-payments.service';
import {
  CiroFuelPaymentWalletService,
  InsufficientFuelWalletBalanceException,
} from './ciro-fuel-payment-wallet.service';
import { CIRO_FUEL_TRANSFER_PROVIDER } from './payment-transfer.provider';
import { FuelNotificationsService } from './fuel-notifications.service';

describe('CiroFuelPaymentsService', () => {
  let service: CiroFuelPaymentsService;
  const transactionId = 'c0a80123-4567-489a-9abc-123456789012';
  const ownerId = '507f1f77bcf86cd799439011';
  const transaction = {
    _id: transactionId,
    amountPaid: 12.34,
    owner: new Types.ObjectId(ownerId),
    paymentAttempt: 1,
  };
  const repository = {
    claimForPayment: jest.fn(),
    markTransferSucceeded: jest.fn(),
    markPaymentCompleted: jest.fn(),
    markPaymentFailed: jest.fn(),
    returnPaymentToPending: jest.fn(),
  };
  const paymentWallet = {
    reservePayment: jest.fn(),
    settlePayment: jest.fn(),
    releasePayment: jest.fn(),
  };
  const transferProvider = { transfer: jest.fn() };
  const notifications = {
    paymentCompleted: jest.fn(),
    paymentFailed: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    repository.claimForPayment.mockResolvedValue(transaction);
    repository.markTransferSucceeded.mockResolvedValue(transaction);
    repository.markPaymentCompleted.mockResolvedValue(transaction);
    repository.markPaymentFailed.mockResolvedValue(transaction);
    repository.returnPaymentToPending.mockResolvedValue(transaction);
    notifications.paymentCompleted.mockResolvedValue(undefined);
    notifications.paymentFailed.mockResolvedValue(undefined);
    paymentWallet.reservePayment.mockResolvedValue({ attempt: 1 });
    paymentWallet.settlePayment.mockResolvedValue(undefined);
    paymentWallet.releasePayment.mockResolvedValue(undefined);
    transferProvider.transfer.mockResolvedValue({
      providerReference: `mock-${transactionId}`,
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CiroFuelPaymentsService,
        {
          provide: CiroFuelTransactionsRepository,
          useValue: repository,
        },
        { provide: CiroFuelPaymentWalletService, useValue: paymentWallet },
        { provide: FuelNotificationsService, useValue: notifications },
        {
          provide: CIRO_FUEL_TRANSFER_PROVIDER,
          useValue: transferProvider,
        },
      ],
    }).compile();

    service = module.get<CiroFuelPaymentsService>(CiroFuelPaymentsService);
  });

  it('reserves, transfers, settles, then completes the pending transaction', async () => {
    await service.processPendingTransaction(transactionId);

    expect(paymentWallet.reservePayment).toHaveBeenCalledWith(
      ownerId,
      transactionId,
      1234,
      1,
    );
    expect(transferProvider.transfer).toHaveBeenCalledWith({
      sourceCardReference: 'bank_card1',
      destinationCardReference: 'bank_card2',
      amountMinor: 1234,
      currency: 'SAR',
      idempotencyKey: transactionId,
    });
    expect(repository.markTransferSucceeded).toHaveBeenCalledWith(
      transactionId,
      `mock-${transactionId}`,
    );
    expect(paymentWallet.settlePayment).toHaveBeenCalledWith(
      ownerId,
      transactionId,
      1234,
      1,
    );
    expect(repository.markPaymentCompleted).toHaveBeenCalledWith(transactionId);
    expect(notifications.paymentCompleted).toHaveBeenCalledWith(transaction);
    expect(notifications.paymentFailed).not.toHaveBeenCalled();
  });

  it('marks insufficient-wallet transactions failed without transferring', async () => {
    paymentWallet.reservePayment.mockRejectedValue(
      new InsufficientFuelWalletBalanceException(),
    );

    await expect(
      service.processPendingTransaction(transactionId),
    ).resolves.toBeUndefined();

    expect(repository.markPaymentFailed).toHaveBeenCalledWith(
      transactionId,
      PaymentFailureReason.INSUFFICIENT_BALANCE,
    );
    expect(transferProvider.transfer).not.toHaveBeenCalled();
    expect(notifications.paymentFailed).toHaveBeenCalledWith(transaction);
    expect(notifications.paymentCompleted).not.toHaveBeenCalled();
  });

  it('does not push when a retry is queued after a transfer failure', async () => {
    transferProvider.transfer.mockRejectedValue(new Error('boom'));
    await expect(
      service.processPendingTransaction(transactionId),
    ).rejects.toThrow('boom');
    expect(notifications.paymentFailed).not.toHaveBeenCalled();
    expect(notifications.paymentCompleted).not.toHaveBeenCalled();
  });

  it('releases reserved funds and allows queue retry after transfer failure', async () => {
    const transferError = new Error('Mock transfer failed');
    transferProvider.transfer.mockRejectedValue(transferError);

    await expect(service.processPendingTransaction(transactionId)).rejects.toBe(
      transferError,
    );

    expect(paymentWallet.releasePayment).toHaveBeenCalledWith(
      ownerId,
      transactionId,
      1234,
      1,
    );
    expect(repository.returnPaymentToPending).toHaveBeenCalledWith(
      transactionId,
    );
    expect(paymentWallet.settlePayment).not.toHaveBeenCalled();
  });

  it('does not release the hold when provider success cannot be recorded', async () => {
    repository.markTransferSucceeded.mockResolvedValue(null);

    await expect(
      service.processPendingTransaction(transactionId),
    ).rejects.toThrow('Transaction changed while recording transfer success');

    expect(paymentWallet.releasePayment).not.toHaveBeenCalled();
    expect(repository.returnPaymentToPending).toHaveBeenCalledWith(
      transactionId,
    );
    expect(paymentWallet.settlePayment).not.toHaveBeenCalled();
  });

  it('does not repeat a transfer after its success was recorded', async () => {
    repository.claimForPayment.mockResolvedValue({
      ...transaction,
      transferSucceededAt: new Date(),
    });

    await service.processPendingTransaction(transactionId);

    expect(transferProvider.transfer).not.toHaveBeenCalled();
    expect(paymentWallet.settlePayment).toHaveBeenCalledWith(
      ownerId,
      transactionId,
      1234,
      1,
    );
    expect(repository.markPaymentCompleted).toHaveBeenCalledWith(transactionId);
  });

  it('does nothing when another worker owns the transaction', async () => {
    repository.claimForPayment.mockResolvedValue(null);

    await service.processPendingTransaction(transactionId);

    expect(paymentWallet.reservePayment).not.toHaveBeenCalled();
    expect(transferProvider.transfer).not.toHaveBeenCalled();
  });
});
