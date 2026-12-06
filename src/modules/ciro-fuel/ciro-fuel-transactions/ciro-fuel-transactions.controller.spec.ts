import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CiroFuelTransactionsController } from './ciro-fuel-transactions.controller';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionMapper } from './mapper/ciro-fuel-transaction.mapper';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { TransactionStatus } from './enum/transaction-status.enum';
import { CiroFuelTransaction } from './schemas/ciro-fuel-transaction.schema';

describe('CiroFuelTransactionsController', () => {
  let controller: CiroFuelTransactionsController;
  const service = {
    create: jest.fn(),
    findById: jest.fn(),
    findAllByOwnerId: jest.fn(),
    findAllByDriverId: jest.fn(),
    findByIdFor: jest.fn(),
  };
  const userId = '507f1f77bcf86cd799439014';
  const req = { user: { userId } };
  const transaction: CiroFuelTransaction = {
    _id: '3f2b6c1e-8a4d-4f7e-9b1a-2c3d4e5f6a7b',
    amountPaid: 20,
    amountRefueled: 5,
    station: new Types.ObjectId('507f1f77bcf86cd799439011'),
    car: new Types.ObjectId('507f1f77bcf86cd799439012'),
    driver: new Types.ObjectId('507f1f77bcf86cd799439013'),
    owner: new Types.ObjectId('507f1f77bcf86cd799439014'),
    paymentVerification: new Types.ObjectId('507f1f77bcf86cd799439015'),
    fuelType: FuelTypes.GASOLINE_91,
    status: TransactionStatus.PENDING,
    paymentAttempt: 0,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CiroFuelTransactionsController],
      providers: [
        {
          provide: CiroFuelTransactionsService,
          useValue: service,
        },
        // AdminKeyGuard on the admin routes is instantiated with the module.
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    controller = module.get<CiroFuelTransactionsController>(
      CiroFuelTransactionsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it("gets a transaction the caller is part of", async () => {
    service.findByIdFor.mockResolvedValue(transaction);

    await expect(controller.findById(req, transaction._id)).resolves.toEqual(
      CiroFuelTransactionMapper.toResponseDto(transaction),
    );
    expect(service.findByIdFor).toHaveBeenCalledWith(transaction._id, userId);
  });

  it("lists the caller's paid transactions", async () => {
    service.findAllByOwnerId.mockResolvedValue([transaction]);

    await expect(controller.findMine(req)).resolves.toEqual(
      CiroFuelTransactionMapper.toResponseDtos([transaction]),
    );
    expect(service.findAllByOwnerId).toHaveBeenCalledWith(userId);
  });

  it("lists the caller's driven transactions", async () => {
    service.findAllByDriverId.mockResolvedValue([transaction]);

    await expect(controller.findDriven(req)).resolves.toEqual(
      CiroFuelTransactionMapper.toResponseDtos([transaction]),
    );
    expect(service.findAllByDriverId).toHaveBeenCalledWith(userId);
  });

  it('admin-lists transactions by owner', async () => {
    service.findAllByOwnerId.mockResolvedValue([transaction]);

    await expect(
      controller.findAllByOwnerId(transaction.owner.toString()),
    ).resolves.toEqual(CiroFuelTransactionMapper.toResponseDtos([transaction]));
  });

  it('admin-gets any transaction', async () => {
    service.findById.mockResolvedValue(transaction);

    await expect(controller.adminFindById(transaction._id)).resolves.toEqual(
      CiroFuelTransactionMapper.toResponseDto(transaction),
    );
    expect(service.findById).toHaveBeenCalledWith(transaction._id);
  });
});
