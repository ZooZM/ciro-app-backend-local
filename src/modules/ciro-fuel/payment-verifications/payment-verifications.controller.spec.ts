import { Test, TestingModule } from '@nestjs/testing';
import { paymentVerificationsController } from './payment-verifications.controller';
import { PaymentVerificationsService } from './payment-verifications.service';
import { CreatePaymentVerificationDto } from './dto/create-payment-verification.dto';
import { CreatePumpReadingDto } from './dto/create-pump-reading.dto';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { Types } from 'mongoose';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import { PaymentVerificationMapper } from './mapper/payment-verification.mapper';

describe('paymentVerificationsController', () => {
  let controller: paymentVerificationsController;
  let service: {
    start: jest.Mock;
    get: jest.Mock;
    uploadDashboardBefore: jest.Mock;
    uploadPumpReading: jest.Mock;
    uploadDashboardAfter: jest.Mock;
    complete: jest.Mock;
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
      uploadDashboardBefore: jest.fn(),
      uploadPumpReading: jest.fn(),
      uploadDashboardAfter: jest.fn(),
      complete: jest.fn(),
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

    await expect(controller.start(request, dto)).resolves.toEqual(
      PaymentVerificationMapper.toResponseDto(verification),
    );
    expect(service.start).toHaveBeenCalledWith(request.user.userId, dto);
  });

  it('maps a verification fetched for the authenticated driver', async () => {
    const request = { user: { userId: '507f1f77bcf86cd799439013' } };
    service.get.mockResolvedValue(verification);

    await expect(
      controller.get(request, verification._id.toString()),
    ).resolves.toEqual(PaymentVerificationMapper.toResponseDto(verification));
    expect(service.get).toHaveBeenCalledWith(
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
});
