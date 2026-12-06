import { Types } from 'mongoose';
import { NotFoundException } from '@nestjs/common';
import { CiroFuelTransactionMapper } from './mapper/ciro-fuel-transaction.mapper';
import { Test, TestingModule } from '@nestjs/testing';
import { getQueueToken } from '@nestjs/bullmq';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionsRepository } from './ciro-fuel-transactions.repository';
import { CreateCiroFuelTransactionDto } from './dto/create-ciro-fuel-transaction.dto';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { TransactionsService } from '../../transactions/transactions.service';
import {
  CIRO_FUEL_PAYMENT_JOB,
  CIRO_FUEL_PAYMENT_QUEUE,
} from './ciro-fuel-payment.constants';

describe('CiroFuelTransactionsService', () => {
  let service: CiroFuelTransactionsService;
  const transactionsService = { create: jest.fn() };
  const paymentQueue = { add: jest.fn() };
  const repository = {
    create: jest.fn(),
    findById: jest.fn(),
    findDetailById: jest.fn(),
    findAllByOwnerId: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    transactionsService.create.mockResolvedValue({ _id: 'generic-id' });
    paymentQueue.add.mockResolvedValue({});
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CiroFuelTransactionsService,
        { provide: CiroFuelTransactionsRepository, useValue: repository },
        { provide: TransactionsService, useValue: transactionsService },
        {
          provide: getQueueToken(CIRO_FUEL_PAYMENT_QUEUE),
          useValue: paymentQueue,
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
      }),
    );
  });

  it('finds a transaction by ID through the repository', async () => {
    const transaction = { _id: 'transaction-id' };
    repository.findById.mockResolvedValue(transaction);

    await expect(service.findById('transaction-id')).resolves.toBe(transaction);
    expect(repository.findById).toHaveBeenCalledWith('transaction-id');
  });

  it('finds transactions by owner through the repository', async () => {
    const ownerId = '507f1f77bcf86cd799439014';
    const transactions = [{ _id: 'transaction-id' }];
    repository.findAllByOwnerId.mockResolvedValue(transactions);

    await expect(service.findAllByOwnerId(ownerId)).resolves.toBe(transactions);
    expect(repository.findAllByOwnerId).toHaveBeenCalledWith(ownerId);
  });

  describe('detail (B-16)', () => {
    const oid = () => new Types.ObjectId();
    const detail = () => ({
      _id: 'tx-1',
      amountPaid: 104.2,
      amountRefueled: 44.72,
      station: { _id: oid(), name: 'Ciro Station', address: 'Olaya' },
      car: {
        _id: oid(),
        brand: 'Toyota',
        model: 'Camry',
        licensePlate: 'ABC1234',
        image: '/c.jpg',
      },
      driver: { _id: oid(), name: 'Sara', avatarUrl: '/s.png' },
      owner: oid(),
      paymentVerification: {
        _id: oid(),
        authoritativeUnitPrice: 2.33,
        odometerBeforeKm: 152340,
        distanceToEmptyBeforeKm: 80,
        ocrRawBefore: 'ODO 152340',
        odometerAfterKm: 152342,
        carDashboardImageBefore: 'a.jpg',
        pumper_image: 'b.jpg',
      },
      fuelType: FuelTypes.GASOLINE_95,
      status: 'completed',
      paymentAttempt: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    it('findDetailById returns the populated transaction', async () => {
      const d = detail();
      repository.findDetailById.mockResolvedValue(d);
      await expect(service.findDetailById('tx-1')).resolves.toBe(d);
    });

    it('404 when it does not exist', async () => {
      repository.findDetailById.mockResolvedValue(null);
      await expect(service.findDetailById('x')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('the DTO has the car, driver, station, unit price, readings and evidence flags', () => {
      const dto = CiroFuelTransactionMapper.toDetailResponseDto(
        detail() as never,
      );
      expect(dto.car.brand).toBe('Toyota');
      expect(dto.driver.name).toBe('Sara');
      expect(dto.station).toMatchObject({
        name: 'Ciro Station',
        address: 'Olaya',
      });
      expect(dto.unitPrice).toBe(2.33);
      expect(dto.readings.before).toEqual({
        odometerKm: 152340,
        distanceToEmptyKm: 80,
      });
      expect(dto.evidence).toEqual({
        dashboardBefore: true,
        pump: true,
        dashboardAfter: false,
      });
      // The raw OCR text is never returned.
      expect(JSON.stringify(dto)).not.toContain('ODO 152340');
    });

    it('a transaction with ids only still maps', () => {
      const d = { ...detail(), paymentVerification: oid() };
      const dto = CiroFuelTransactionMapper.toDetailResponseDto({
        ...d,
        station: oid(),
        car: oid(),
        driver: oid(),
      } as never);
      expect(dto.evidence).toEqual({
        dashboardBefore: false,
        pump: false,
        dashboardAfter: false,
      });
      expect(dto.readings).toEqual({});
    });
  });
});
