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
    findDetailById: jest.fn(),
    findAllByOwnerId: jest.fn(),
  };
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
      ],
    }).compile();

    controller = module.get<CiroFuelTransactionsController>(
      CiroFuelTransactionsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('maps a transaction response', async () => {
    service.findDetailById.mockResolvedValue(transaction);

    await expect(controller.findById(transaction._id)).resolves.toEqual(
      CiroFuelTransactionMapper.toDetailResponseDto(transaction),
    );
    expect(service.findDetailById).toHaveBeenCalledWith(transaction._id);
  });

  it('maps transaction lists to response DTOs', async () => {
    service.findAllByOwnerId.mockResolvedValue([transaction]);

    await expect(
      controller.findAllByOwnerId(transaction.owner.toString()),
    ).resolves.toEqual(CiroFuelTransactionMapper.toResponseDtos([transaction]));
  });
});
