import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { getQueueToken } from '@nestjs/bullmq';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionsRepository } from './ciro-fuel-transactions.repository';
import { CreateCiroFuelTransactionDto } from './dto/create-ciro-fuel-transaction.dto';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { TransactionsService } from '../../transactions/transactions.service';
import {
  CIRO_FUEL_PAYMENT_CONFIG,
  CIRO_FUEL_PAYMENT_JOB,
  CIRO_FUEL_PAYMENT_QUEUE,
  CIRO_FUEL_SWEEP_BATCH,
  DEFAULT_PAYMENT_CONFIG,
} from './ciro-fuel-payment.constants';
import type { PaymentVerification } from '../payment-verifications/schemas/payment-verification.schema';

describe('CiroFuelTransactionsService', () => {
  let service: CiroFuelTransactionsService;
  const transactionsService = { create: jest.fn() };
  const paymentQueue = { add: jest.fn(), addBulk: jest.fn() };
  const repository = {
    create: jest.fn(),
    findById: jest.fn(),
    findPageByOwnerId: jest.fn(),
    findPageByDriverId: jest.fn(),
    findAcceptedVerificationsWithoutTransaction: jest.fn(),
    findIdsNeedingPaymentProcessing: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    transactionsService.create.mockResolvedValue({ _id: 'generic-id' });
    paymentQueue.add.mockResolvedValue({});
    paymentQueue.addBulk.mockResolvedValue([]);
    repository.create.mockResolvedValue({ _id: 'transaction-id' });
    repository.findAcceptedVerificationsWithoutTransaction.mockResolvedValue(
      [],
    );
    repository.findIdsNeedingPaymentProcessing.mockResolvedValue([]);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CiroFuelTransactionsService,
        { provide: CiroFuelTransactionsRepository, useValue: repository },
        { provide: TransactionsService, useValue: transactionsService },
        {
          provide: getQueueToken(CIRO_FUEL_PAYMENT_QUEUE),
          useValue: paymentQueue,
        },
        {
          provide: CIRO_FUEL_PAYMENT_CONFIG,
          useValue: DEFAULT_PAYMENT_CONFIG,
        },
      ],
    }).compile();

    service = module.get<CiroFuelTransactionsService>(
      CiroFuelTransactionsService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('creates a transaction through the repository', async () => {
    const dto: CreateCiroFuelTransactionDto = {
      amountPaid: 20,
      amountHalalas: 2000,
      amountRefueled: 5,
      station: '507f1f77bcf86cd799439011',
      car: '507f1f77bcf86cd799439012',
      driver: '507f1f77bcf86cd799439013',
      owner: '507f1f77bcf86cd799439014',
      paymentVerification: '507f1f77bcf86cd799439015',
      fuelType: FuelTypes.GASOLINE_91,
    };
    const fuelTransaction = { _id: 'transaction-id' };
    const transaction = { _id: 'generic-id' };
    repository.create.mockResolvedValue(fuelTransaction);
    transactionsService.create.mockResolvedValue(transaction);

    await expect(service.create(dto)).resolves.toBe(transaction);
    expect(repository.create).toHaveBeenCalledWith(dto);
    expect(transactionsService.create).toHaveBeenCalledWith({
      type: 'CiroFuelTransaction',
      transaction: fuelTransaction._id,
    });
    expect(paymentQueue.add).toHaveBeenCalledWith(
      CIRO_FUEL_PAYMENT_JOB,
      { transactionId: fuelTransaction._id },
      expect.objectContaining({
        jobId: `ciro-fuel-payment-${fuelTransaction._id}`,
        attempts: DEFAULT_PAYMENT_CONFIG.jobAttempts,
      }),
    );
  });

  describe('createFromVerification', () => {
    const verification = {
      _id: new Types.ObjectId('507f1f77bcf86cd799439015'),
      station: new Types.ObjectId('507f1f77bcf86cd799439011'),
      car: new Types.ObjectId('507f1f77bcf86cd799439012'),
      driver: new Types.ObjectId('507f1f77bcf86cd799439013'),
      carOwnerIdSnapshot: '507f1f77bcf86cd799439014',
      calculatedTotalAmount: 89.82,
      liters: 41.2,
      fuelType: FuelTypes.GASOLINE_91,
    } as unknown as PaymentVerification;

    it('creates the transaction with the amount in halalas', async () => {
      await service.createFromVerification(verification);

      expect(repository.create).toHaveBeenCalledWith({
        amountPaid: 89.82,
        amountHalalas: 8982,
        amountRefueled: 41.2,
        station: '507f1f77bcf86cd799439011',
        car: '507f1f77bcf86cd799439012',
        driver: '507f1f77bcf86cd799439013',
        owner: '507f1f77bcf86cd799439014',
        paymentVerification: '507f1f77bcf86cd799439015',
        fuelType: FuelTypes.GASOLINE_91,
      });
      expect(paymentQueue.add).toHaveBeenCalled();
    });

    it.each([
      'calculatedTotalAmount',
      'liters',
      'fuelType',
      'carOwnerIdSnapshot',
    ])('rejects a verification without %s', async (field) => {
      const incomplete = {
        ...verification,
        [field]: undefined,
      } as PaymentVerification;

      await expect(
        service.createFromVerification(incomplete),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('sweep', () => {
    it('does nothing when there is nothing to recover', async () => {
      await service.sweep();

      expect(repository.create).not.toHaveBeenCalled();
      expect(paymentQueue.addBulk).not.toHaveBeenCalled();
    });

    it('queues every payment that needs processing in one bulk call', async () => {
      repository.findIdsNeedingPaymentProcessing.mockResolvedValue([
        'tx-1',
        'tx-2',
      ]);

      await service.sweep();

      expect(repository.findIdsNeedingPaymentProcessing).toHaveBeenCalledWith(
        expect.any(Date),
        CIRO_FUEL_SWEEP_BATCH,
      );
      expect(paymentQueue.addBulk).toHaveBeenCalledWith([
        {
          name: CIRO_FUEL_PAYMENT_JOB,
          data: { transactionId: 'tx-1' },
          opts: expect.objectContaining({ jobId: 'ciro-fuel-payment-tx-1' }),
        },
        {
          name: CIRO_FUEL_PAYMENT_JOB,
          data: { transactionId: 'tx-2' },
          opts: expect.objectContaining({ jobId: 'ciro-fuel-payment-tx-2' }),
        },
      ]);
    });

    it('creates missing transactions and keeps going past a bad one', async () => {
      const good = {
        _id: new Types.ObjectId(),
        station: new Types.ObjectId(),
        car: new Types.ObjectId(),
        driver: new Types.ObjectId(),
        carOwnerIdSnapshot: new Types.ObjectId().toString(),
        calculatedTotalAmount: 10,
        liters: 4,
        fuelType: FuelTypes.GASOLINE_91,
      };
      const bad = { ...good, _id: new Types.ObjectId(), liters: undefined };
      repository.findAcceptedVerificationsWithoutTransaction.mockResolvedValue([
        bad,
        good,
      ]);

      await service.sweep();

      const [from, to, limit] = repository
        .findAcceptedVerificationsWithoutTransaction.mock.calls[0] as [
        Date,
        Date,
        number,
      ];
      expect(from.getTime()).toBeLessThan(to.getTime());
      expect(limit).toBe(CIRO_FUEL_SWEEP_BATCH);
      expect(repository.create).toHaveBeenCalledTimes(1);
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentVerification: good._id.toString(),
          amountHalalas: 1000,
        }),
      );
    });
  });

  it('finds a transaction by ID through the repository', async () => {
    const transaction = { _id: 'transaction-id' };
    repository.findById.mockResolvedValue(transaction);

    await expect(service.findById('transaction-id')).resolves.toBe(transaction);
    expect(repository.findById).toHaveBeenCalledWith('transaction-id');
  });

  it('finds a page of transactions by owner through the repository', async () => {
    const ownerId = '507f1f77bcf86cd799439014';
    const query = { limit: 10 };
    const page = { items: [{ _id: 'transaction-id' }], nextCursor: null };
    repository.findPageByOwnerId.mockResolvedValue(page);

    await expect(service.findPageByOwnerId(ownerId, query)).resolves.toBe(page);
    expect(repository.findPageByOwnerId).toHaveBeenCalledWith(ownerId, query);
  });

  it('finds a page of transactions by driver through the repository', async () => {
    const driverId = '507f1f77bcf86cd799439013';
    const query = { limit: 10 };
    const page = { items: [{ _id: 'transaction-id' }], nextCursor: null };
    repository.findPageByDriverId.mockResolvedValue(page);

    await expect(service.findPageByDriverId(driverId, query)).resolves.toBe(
      page,
    );
    expect(repository.findPageByDriverId).toHaveBeenCalledWith(driverId, query);
  });

  describe('findByIdFor', () => {
    const ownerId = '507f1f77bcf86cd799439014';
    const driverId = '507f1f77bcf86cd799439013';
    const transaction = {
      _id: 'transaction-id',
      owner: new Types.ObjectId(ownerId),
      driver: new Types.ObjectId(driverId),
    };

    beforeEach(() => {
      repository.findById.mockResolvedValue(transaction);
    });

    it.each([
      ['owner', ownerId],
      ['driver', driverId],
    ])('returns the transaction to its %s', async (_label, userId) => {
      await expect(service.findByIdFor('transaction-id', userId)).resolves.toBe(
        transaction,
      );
    });

    it('hides the transaction from anyone else', async () => {
      await expect(
        service.findByIdFor('transaction-id', '507f1f77bcf86cd799439099'),
      ).rejects.toThrow(new NotFoundException('Fuel transaction not found'));
    });
  });
});
