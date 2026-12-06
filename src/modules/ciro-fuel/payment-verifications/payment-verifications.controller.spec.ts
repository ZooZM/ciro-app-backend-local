import { Test, TestingModule } from '@nestjs/testing';
import { paymentVerificationsController } from './payment-verifications.controller';
import { PaymentVerificationsService } from './payment-verifications.service';
import { CreatePaymentVerificationDto } from './dto/create-payment-verification.dto';
import { CreatePumpReadingDto } from './dto/create-pump-reading.dto';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { Types } from 'mongoose';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDashboardBeforeDto } from './dto/create-dashboard-before.dto';
import { CreateDashboardAfterDto } from './dto/create-dashboard-after.dto';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import { PaymentVerificationMapper } from './mapper/payment-verification.mapper';

describe('paymentVerificationsController', () => {
  let controller: paymentVerificationsController;
  let service: {
    start: jest.Mock;
    get: jest.Mock;
    getForDriverOrOwner: jest.Mock;
    uploadDashboardBefore: jest.Mock;
    uploadPumpReading: jest.Mock;
    uploadDashboardAfter: jest.Mock;
    complete: jest.Mock;
    toResponse: jest.Mock;
    findActiveForDriver: jest.Mock;
  };
  const verification = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439011'),
    car: new Types.ObjectId('507f1f77bcf86cd799439012'),
    driver: new Types.ObjectId('507f1f77bcf86cd799439013'),
    station: new Types.ObjectId('507f1f77bcf86cd799439014'),
    status: PaymentVerificationStatus.NFC_SCANNED,
    rejectionReasons: [],
  };

  beforeEach(async () => {
    service = {
      start: jest.fn(),
      get: jest.fn(),
      getForDriverOrOwner: jest.fn(),
      uploadDashboardBefore: jest.fn(),
      uploadPumpReading: jest.fn(),
      uploadDashboardAfter: jest.fn(),
      complete: jest.fn(),
      cancel: jest.fn(),
      toResponse: jest.fn((v: never) =>
        Promise.resolve(PaymentVerificationMapper.toResponseDto(v)),
      ),
      toStartResponse: jest.fn((v: never) =>
        Promise.resolve({
          ...PaymentVerificationMapper.toResponseDto(v),
          ownerWalletCoversFullTank: true,
        }),
      ),
      findActiveForDriver: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [paymentVerificationsController],
      providers: [{ provide: PaymentVerificationsService, useValue: service }],
    }).compile();

    controller = module.get<paymentVerificationsController>(
      paymentVerificationsController,
    );
  });

  it('starts a verification using the authenticated driver', async () => {
    const dto: CreatePaymentVerificationDto = {
      nfcId: 'nfc-tag-1',
      lng: -73.9857,
      lat: 40.7484,
    };
    const request = { user: { userId: '507f1f77bcf86cd799439011' } };
    service.start.mockResolvedValue(verification);

    await expect(controller.start(request, dto)).resolves.toEqual({
      ...PaymentVerificationMapper.toResponseDto(verification),
      ownerWalletCoversFullTank: true,
    });
    expect(service.start).toHaveBeenCalledWith(request.user.userId, dto);
  });

  it('cancels the open session for the authenticated driver', async () => {
    const request = { user: { userId: '507f1f77bcf86cd799439013' } };
    const canceled = {
      ...verification,
      status: PaymentVerificationStatus.CANCELED,
    };
    service.cancel.mockResolvedValue(canceled);

    await expect(
      controller.cancel(request, verification._id.toString()),
    ).resolves.toEqual(PaymentVerificationMapper.toResponseDto(canceled));
    expect(service.cancel).toHaveBeenCalledWith(
      verification._id.toString(),
      request.user.userId,
    );
  });

  it('maps a verification fetched for the authenticated driver', async () => {
    const request = { user: { userId: '507f1f77bcf86cd799439013' } };
    service.getForDriverOrOwner.mockResolvedValue(verification);

    await expect(
      controller.get(request, verification._id.toString()),
    ).resolves.toEqual(PaymentVerificationMapper.toResponseDto(verification));
    expect(service.getForDriverOrOwner).toHaveBeenCalledWith(
      verification._id.toString(),
      request.user.userId,
    );
  });

  it('passes pump readings and image to the service', async () => {
    const request = { user: { userId: '507f1f77bcf86cd799439011' } };
    const dto: CreatePumpReadingDto = {
      fuelType: FuelTypes.GASOLINE_91,
      liters: 41.2,
      unitPrice: 2.18,
      totalAmount: 89.82,
    };
    const file = { filename: 'pump.jpg' } as Express.Multer.File;
    const pumpVerification = {
      ...verification,
      status: PaymentVerificationStatus.PUMP_READING_CAPTURED,
    };
    service.uploadPumpReading.mockResolvedValue(pumpVerification);

    await expect(
      controller.uploadPumpReading(request, 'verification-1', dto, file),
    ).resolves.toEqual(
      PaymentVerificationMapper.toResponseDto(pumpVerification),
    );
    expect(service.uploadPumpReading).toHaveBeenCalledWith(
      'verification-1',
      request.user.userId,
      dto,
      file,
    );
  });

  it("returns the caller's open session, or null (B-13)", async () => {
    const request = { user: { userId: '507f1f77bcf86cd799439013' } };
    service.findActiveForDriver.mockResolvedValue(verification);
    await expect(controller.getActive(request)).resolves.toEqual(
      PaymentVerificationMapper.toResponseDto(verification),
    );
    service.findActiveForDriver.mockResolvedValue(null);
    await expect(controller.getActive(request)).resolves.toBeNull();
  });

  it('routes GET /active before GET /:id', () => {
    const proto = paymentVerificationsController.prototype;
    const names = Object.getOwnPropertyNames(proto);
    expect(names.indexOf('getActive')).toBeLessThan(names.indexOf('get'));
  });
});

describe('dashboard readings DTOs (B-01)', () => {
  const check = async (cls: new () => object, plain: object) => {
    return validate(plainToInstance(cls, plain));
  };

  it('accepts valid readings sent as multipart strings', async () => {
    const errors = await check(CreateDashboardBeforeDto, {
      odometerKm: '152340',
      distanceToEmptyKm: '80',
      dashboardQrValue: 'ciro-fuel:car:04A2',
      ocrRaw: 'ODO 152340',
    });
    expect(errors).toHaveLength(0);
  });

  it.each([
    ['odometerKm', '2000000'],
    ['odometerKm', '-1'],
    ['odometerKm', '1.5'],
    ['distanceToEmptyKm', '1501'],
    ['dashboardQrValue', 'x'.repeat(257)],
    ['ocrRaw', 'x'.repeat(4001)],
  ])('rejects %s = %s', async (field, value) => {
    const errors = await check(CreateDashboardBeforeDto, { [field]: value });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('dashboard-after validates the same ranges', async () => {
    expect(
      await check(CreateDashboardAfterDto, {
        currentTankLevelLiters: '45',
        odometerKm: '152342',
        distanceToEmptyKm: '610',
      }),
    ).toHaveLength(0);
    expect(
      (
        await check(CreateDashboardAfterDto, {
          currentTankLevelLiters: '45',
          distanceToEmptyKm: '9999',
        })
      ).length,
    ).toBeGreaterThan(0);
  });
});
