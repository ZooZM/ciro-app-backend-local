import { Test, TestingModule } from '@nestjs/testing';
import { PaymentVerificationsController } from './payment-verifications.controller';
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

describe('PaymentVerificationsController', () => {
  let controller: PaymentVerificationsController;
  let service: {
    start: jest.Mock;
    get: jest.Mock;
    getForDriverOrOwner: jest.Mock;
    findPageForDriver: jest.Mock;
    uploadDashboardBefore: jest.Mock;
    uploadPumpReading: jest.Mock;
    uploadDashboardAfter: jest.Mock;
    complete: jest.Mock;
    cancel: jest.Mock;
    toResponse: jest.Mock;
    toStartResponse: jest.Mock;
    findActiveForDriver: jest.Mock;
    requestManualReview: jest.Mock;
    findPendingReviewsForOwner: jest.Mock;
    getReviewForOwner: jest.Mock;
    approveManualReview: jest.Mock;
    rejectManualReview: jest.Mock;
  };
  const verificationId = '507f1f77bcf86cd799439011';
  const verification = {
    _id: new Types.ObjectId(verificationId),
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
      findPageForDriver: jest.fn(),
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
      requestManualReview: jest.fn(),
      findPendingReviewsForOwner: jest.fn(),
      getReviewForOwner: jest.fn(),
      approveManualReview: jest.fn(),
      rejectManualReview: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [PaymentVerificationsController],
      providers: [{ provide: PaymentVerificationsService, useValue: service }],
    }).compile();

    controller = module.get<PaymentVerificationsController>(
      PaymentVerificationsController,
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

    await expect(controller.get(request, verificationId)).resolves.toEqual(
      PaymentVerificationMapper.toResponseDto(verification),
    );
    // B-16: the driver or the car's owner may read it.
    expect(service.getForDriverOrOwner).toHaveBeenCalledWith(
      verificationId,
      request.user.userId,
    );
  });

  it("lists a page of the caller's verifications", async () => {
    const request = { user: { userId: '507f1f77bcf86cd799439013' } };
    const query = { limit: 10 };
    service.findPageForDriver.mockResolvedValue({
      items: [verification],
      nextCursor: 'next',
    });

    await expect(controller.findMine(request, query)).resolves.toEqual({
      items: [PaymentVerificationMapper.toResponseDto(verification)],
      nextCursor: 'next',
    });
    expect(service.findPageForDriver).toHaveBeenCalledWith(
      request.user.userId,
      query,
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
      pumper_image: 'pump.jpg',
      status: PaymentVerificationStatus.PUMP_READING_CAPTURED,
    };
    service.uploadPumpReading.mockResolvedValue(pumpVerification);

    await expect(
      controller.uploadPumpReading(request, verificationId, dto, file),
    ).resolves.toEqual(
      PaymentVerificationMapper.toResponseDto(pumpVerification),
    );
    expect(service.uploadPumpReading).toHaveBeenCalledWith(
      verificationId,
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
    const proto = PaymentVerificationsController.prototype;
    const names = Object.getOwnPropertyNames(proto);
    expect(names.indexOf('getActive')).toBeLessThan(names.indexOf('get'));
  });

  describe('manual verification', () => {
    const ownerRequest = { user: { userId: '507f1f77bcf86cd799439015' } };
    const pending = {
      ...verification,
      status: PaymentVerificationStatus.MANUAL_REVIEW_PENDING,
      manualReview: {
        requestedAt: new Date('2026-01-01T10:00:00.000Z'),
        expiresAt: new Date('2026-01-01T10:10:00.000Z'),
      },
    };

    it('lets the driver request a manual review', async () => {
      const request = { user: { userId: '507f1f77bcf86cd799439013' } };
      const dto = { reason: 'Pump display is blurry' };
      service.requestManualReview.mockResolvedValue(pending);

      await expect(
        controller.requestManualReview(request, verificationId, dto),
      ).resolves.toEqual(PaymentVerificationMapper.toResponseDto(pending));
      expect(service.requestManualReview).toHaveBeenCalledWith(
        verificationId,
        request.user.userId,
        dto,
      );
    });

    it("lists the owner's open reviews", async () => {
      const query = { limit: 10 };
      service.findPendingReviewsForOwner.mockResolvedValue({
        items: [pending],
        nextCursor: null,
      });

      await expect(
        controller.findOwnerReviews(ownerRequest, query),
      ).resolves.toEqual({
        items: [PaymentVerificationMapper.toResponseDto(pending)],
        nextCursor: null,
      });
      expect(service.findPendingReviewsForOwner).toHaveBeenCalledWith(
        ownerRequest.user.userId,
        query,
      );
    });

    it('passes the owner and the liters to approval', async () => {
      const dto = { liters: 20 };
      service.approveManualReview.mockResolvedValue({
        ...pending,
        status: PaymentVerificationStatus.ACCEPTED,
      });

      await controller.approveManualReview(ownerRequest, verificationId, dto);

      expect(service.approveManualReview).toHaveBeenCalledWith(
        verificationId,
        ownerRequest.user.userId,
        dto,
      );
    });

    it('passes the owner and the note to rejection', async () => {
      const dto = { note: 'This is not my car' };
      service.rejectManualReview.mockResolvedValue({
        ...pending,
        status: PaymentVerificationStatus.REJECTED,
      });

      await controller.rejectManualReview(ownerRequest, verificationId, dto);

      expect(service.rejectManualReview).toHaveBeenCalledWith(
        verificationId,
        ownerRequest.user.userId,
        dto,
      );
    });
  });
});

describe('PaymentVerificationMapper', () => {
  it('returns the authenticated image route, never the stored file name', () => {
    const id = '507f1f77bcf86cd799439011';
    const dto = PaymentVerificationMapper.toResponseDto({
      _id: new Types.ObjectId(id),
      car: new Types.ObjectId(),
      driver: new Types.ObjectId(),
      station: new Types.ObjectId(),
      carDashboardImageBefore: 'before.jpg',
      pumper_image: 'pump.jpg',
      rejectionReasons: [],
    });

    expect(dto.carDashboardImageBefore).toBe(
      `/payment-verification/${id}/images/dashboard-before`,
    );
    expect(dto.pumper_image).toBe(`/payment-verification/${id}/images/pump`);
    expect(dto.carDashboardImageAfter).toBeUndefined();
  });

  it('returns the manual review without who decided it', () => {
    const decidedAt = new Date('2026-01-01T10:05:00.000Z');
    const dto = PaymentVerificationMapper.toResponseDto({
      _id: new Types.ObjectId(),
      car: new Types.ObjectId(),
      driver: new Types.ObjectId(),
      station: new Types.ObjectId(),
      rejectionReasons: [],
      manualReview: {
        requestedAt: new Date('2026-01-01T10:00:00.000Z'),
        decidedAt,
        decidedBy: '507f1f77bcf86cd799439015',
        approvedLiters: 20,
      },
    });

    expect(dto.manualReview).toEqual(
      expect.objectContaining({ decidedAt, approvedLiters: 20 }),
    );
    expect(dto.manualReview).not.toHaveProperty('decidedBy');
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
