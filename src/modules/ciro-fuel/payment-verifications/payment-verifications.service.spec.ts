import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { CreatePaymentVerificationDto } from './dto/create-payment-verification.dto';
import { CreatePumpReadingDto } from './dto/create-pump-reading.dto';
import { CreateDashboardAfterDto } from './dto/create-dashboard-after.dto';
import { PaymentVerificationRejectionReason } from './enum/payment-verification-rejection-reason.enum';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import { PaymentVerificationsRepository } from './payment-verifications.repository';
import { PaymentVerificationsService } from './payment-verifications.service';
import { CarsService } from '../cars/cars.service';
import { FuelPricesService } from '../fuel-prices/fuel-prices.service';
import { StationsService } from '../stations/stations.service';
import { CiroFuelTransactionsService } from '../ciro-fuel-transactions/ciro-fuel-transactions.service';
import { FuelNotificationsService } from '../ciro-fuel-transactions/fuel-notifications.service';
import { WalletService } from '../../wallet/wallet.service';
import type {
  PaymentVerification,
  PaymentVerificationDocument,
} from './schemas/payment-verification.schema';

jest.mock('./utils/image-signature.util', () => ({
  hasValidImageSignature: jest.fn().mockResolvedValue(true),
}));

describe('PaymentVerificationsService', () => {
  let service: PaymentVerificationsService;
  let repository: Record<string, jest.Mock>;
  let carsService: {
    findActiveByNfcId: jest.Mock;
    findById: jest.Mock;
  };
  let stationsService: { findNearbyStation: jest.Mock; findById: jest.Mock };
  let fuelPricesService: { getCurrent: jest.Mock };
  let ciroFuelTransactionsService: {
    create: jest.Mock;
    findByPaymentVerification: jest.Mock;
  };
  let walletService: { findUserWallet: jest.Mock };
  let notifications: { sessionRejected: jest.Mock };
  let lastUpdate: Partial<PaymentVerification> | undefined;

  const driverId = '507f1f77bcf86cd799439011';
  const carId = new Types.ObjectId('507f1f77bcf86cd799439013');
  const stationId = '507f1f77bcf86cd799439012';
  const verificationId = '507f1f77bcf86cd799439014';
  const file = { filename: 'image.jpg' } as Express.Multer.File;
  const startDto: CreatePaymentVerificationDto = {
    nfcId: 'nfc-tag-1',
    lng: -73.9857,
    lat: 40.7484,
  };
  const pumpDto: CreatePumpReadingDto = {
    fuelType: FuelTypes.GASOLINE_91,
    liters: 41.2,
    unitPrice: 2.18,
    totalAmount: 89.82,
  };
  const car = {
    _id: carId,
    owner: new Types.ObjectId(driverId),
    drivers: [],
    fuelType: FuelTypes.GASOLINE_91,
    tankCapacity: 60,
  };
  const station = {
    _id: new Types.ObjectId(stationId),
    fuelTypes: [FuelTypes.GASOLINE_91],
  };

  const verification = (
    status: PaymentVerificationStatus,
    changes: Partial<PaymentVerification> = {},
  ): PaymentVerificationDocument =>
    ({
      _id: new Types.ObjectId(verificationId),
      car: carId,
      driver: new Types.ObjectId(driverId),
      station: new Types.ObjectId(stationId),
      status,
      carDashboardImageBefore: '/uploads/payment-verification/before.jpg',
      pumper_image: '/uploads/payment-verification/pump.jpg',
      carDashboardImageAfter: '/uploads/payment-verification/after.jpg',
      fuelType: FuelTypes.GASOLINE_91,
      liters: 41.2,
      unitPrice: 2.18,
      totalAmount: 89.82,
      ...changes,
    }) as PaymentVerificationDocument;

  beforeEach(async () => {
    lastUpdate = undefined;
    repository = {
      expireStaleForCar: jest.fn().mockResolvedValue(undefined),
      create: jest
        .fn()
        .mockResolvedValue(verification(PaymentVerificationStatus.NFC_SCANNED)),
      findByIdForDriverOrOwner: jest.fn(),
      findByIdForDriver: jest
        .fn()
        .mockResolvedValue(
          verification(PaymentVerificationStatus.DASHBOARD_AFTER_FUELING),
        ),
      findById: jest.fn(),
      findActiveForDriver: jest.fn().mockResolvedValue(null),
      cancelOpenForDriver: jest.fn(),
      updateForDriverAtStatus: jest
        .fn()
        .mockImplementation(
          (
            _id: string,
            _driverId: string,
            expectedStatus: PaymentVerificationStatus,
            changes: Partial<PaymentVerification>,
          ) => {
            lastUpdate = changes;
            return Promise.resolve(
              verification(changes.status ?? expectedStatus, changes),
            );
          },
        ),
    };
    carsService = {
      findActiveByNfcId: jest.fn().mockResolvedValue(car),
      findById: jest.fn().mockResolvedValue(car),
    };
    stationsService = {
      findNearbyStation: jest.fn().mockResolvedValue(station),
      findById: jest.fn().mockResolvedValue(station),
    };
    fuelPricesService = {
      getCurrent: jest.fn().mockResolvedValue({
        gasoline_91: 2.18,
        gasoline_95: 2.33,
        gasoline_98: 2.5,
        diesel: 1.15,
        kerosene: 1.33,
      }),
    };
    ciroFuelTransactionsService = {
      create: jest.fn().mockResolvedValue({ _id: 'generic-transaction-id' }),
      findByPaymentVerification: jest.fn().mockResolvedValue(null),
    };

    walletService = {
      findUserWallet: jest
        .fn()
        .mockResolvedValue({ balanceHalalas: 1_000_000 }),
    };
    notifications = { sessionRejected: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PaymentVerificationsService,
        { provide: PaymentVerificationsRepository, useValue: repository },
        { provide: CarsService, useValue: carsService },
        { provide: StationsService, useValue: stationsService },
        { provide: FuelPricesService, useValue: fuelPricesService },
        {
          provide: CiroFuelTransactionsService,
          useValue: ciroFuelTransactionsService,
        },
        { provide: WalletService, useValue: walletService },
        { provide: FuelNotificationsService, useValue: notifications },
      ],
    }).compile();

    service = module.get<PaymentVerificationsService>(
      PaymentVerificationsService,
    );
  });

  it('starts a verification for the authenticated car owner', async () => {
    await service.start(driverId, startDto);

    expect(stationsService.findNearbyStation).toHaveBeenCalledWith(
      startDto.lng,
      startDto.lat,
    );
    expect(stationsService.findById).not.toHaveBeenCalled();
    expect(repository.create).toHaveBeenCalledWith(
      carId,
      driverId,
      station._id,
    );
  });

  it('allows a driver assigned to the scanned car', async () => {
    carsService.findActiveByNfcId.mockResolvedValue({
      ...car,
      owner: new Types.ObjectId('507f1f77bcf86cd799439015'),
      drivers: [new Types.ObjectId(driverId)],
    });

    await expect(service.start(driverId, startDto)).resolves.toBeDefined();
  });

  it('rejects a driver not associated with the scanned car', async () => {
    carsService.findActiveByNfcId.mockResolvedValue({
      ...car,
      owner: new Types.ObjectId('507f1f77bcf86cd799439015'),
      drivers: [],
    });

    await expect(service.start(driverId, startDto)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('rejects NFC tags without an active car', async () => {
    carsService.findActiveByNfcId.mockResolvedValue(null);

    await expect(service.start(driverId, startDto)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('requires the dashboard-before photo before accepting a pump reading', async () => {
    repository.updateForDriverAtStatus.mockResolvedValue(null);
    repository.findByIdForDriver.mockResolvedValue(
      verification(PaymentVerificationStatus.NFC_SCANNED),
    );

    await expect(
      service.uploadPumpReading(verificationId, driverId, pumpDto, file),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('requires an image for each evidence upload', async () => {
    await expect(
      service.uploadDashboardBefore(verificationId, driverId, {}),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.updateForDriverAtStatus).not.toHaveBeenCalled();
  });

  it('rejects a tank level above the car tank capacity', async () => {
    repository.findByIdForDriver.mockResolvedValue(
      verification(PaymentVerificationStatus.PUMP_READING_CAPTURED),
    );
    const dto: CreateDashboardAfterDto = {
      currentTankLevelLiters: 61,
    };

    await expect(
      service.uploadDashboardAfter(verificationId, driverId, dto, file),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.updateForDriverAtStatus).not.toHaveBeenCalled();
  });

  it('accepts a complete verification when pump values match the car, station, and current price', async () => {
    await service.complete(verificationId, driverId);

    expect(repository.updateForDriverAtStatus).toHaveBeenCalledWith(
      verificationId,
      driverId,
      PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
      expect.objectContaining({
        authoritativeUnitPrice: 2.18,
        calculatedTotalAmount: 89.82,
        rejectionReasons: [],
        status: PaymentVerificationStatus.ACCEPTED,
      }),
      expect.any(Date),
    );
    expect(ciroFuelTransactionsService.create).toHaveBeenCalledWith({
      amountPaid: 89.82,
      amountRefueled: 41.2,
      station: stationId,
      car: carId.toString(),
      driver: driverId,
      owner: driverId,
      paymentVerification: verificationId,
      fuelType: FuelTypes.GASOLINE_91,
    });
  });

  it('re-enqueues a transaction when completion is retried after acceptance', async () => {
    repository.findByIdForDriver.mockResolvedValue(
      verification(PaymentVerificationStatus.ACCEPTED, {
        calculatedTotalAmount: 89.82,
        carOwnerIdSnapshot: driverId,
      }),
    );

    await expect(service.complete(verificationId, driverId)).resolves.toEqual(
      expect.objectContaining({ status: PaymentVerificationStatus.ACCEPTED }),
    );

    expect(ciroFuelTransactionsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentVerification: verificationId,
        owner: driverId,
        amountPaid: 89.82,
      }),
    );
    expect(repository.updateForDriverAtStatus).not.toHaveBeenCalled();
  });

  it('rejects mismatched unit price and total instead of accepting them', async () => {
    repository.findByIdForDriver.mockResolvedValue(
      verification(PaymentVerificationStatus.DASHBOARD_AFTER_FUELING, {
        unitPrice: 2.19,
        totalAmount: 89.83,
      }),
    );

    await service.complete(verificationId, driverId);

    expect(lastUpdate?.status).toBe(PaymentVerificationStatus.REJECTED);
    expect(lastUpdate?.rejectionReasons).toEqual([
      PaymentVerificationRejectionReason.UNIT_PRICE_MISMATCH,
      PaymentVerificationRejectionReason.TOTAL_AMOUNT_MISMATCH,
    ]);
    expect(ciroFuelTransactionsService.create).not.toHaveBeenCalled();
  });

  it('rejects fuel not supported by the car or station and volume above tank capacity', async () => {
    repository.findByIdForDriver.mockResolvedValue(
      verification(PaymentVerificationStatus.DASHBOARD_AFTER_FUELING, {
        fuelType: FuelTypes.DIESEL,
        liters: 61,
        unitPrice: 1.15,
        totalAmount: 70.15,
      }),
    );

    await service.complete(verificationId, driverId);

    expect(lastUpdate?.status).toBe(PaymentVerificationStatus.REJECTED);
    expect(lastUpdate?.rejectionReasons).toEqual(
      expect.arrayContaining([
        PaymentVerificationRejectionReason.CAR_FUEL_TYPE_MISMATCH,
        PaymentVerificationRejectionReason.STATION_FUEL_TYPE_UNSUPPORTED,
        PaymentVerificationRejectionReason.FUEL_VOLUME_EXCEEDS_TANK_CAPACITY,
      ]),
    );
  });

  it('does not finalize before all workflow stages are complete', async () => {
    repository.findByIdForDriver.mockResolvedValue(
      verification(PaymentVerificationStatus.PUMP_READING_CAPTURED),
    );

    await expect(
      service.complete(verificationId, driverId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fuelPricesService.getCurrent).not.toHaveBeenCalled();
    expect(repository.updateForDriverAtStatus).not.toHaveBeenCalled();
  });

  it('fails explicitly when the current fuel price is unavailable', async () => {
    fuelPricesService.getCurrent.mockResolvedValue(null);

    await expect(
      service.complete(verificationId, driverId),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(repository.updateForDriverAtStatus).not.toHaveBeenCalled();
  });

  describe('readings and raw OCR (B-01)', () => {
    it('stores dashboard-before readings and the raw text', async () => {
      await service.uploadDashboardBefore(
        verificationId,
        driverId,
        { odometerKm: 152340, distanceToEmptyKm: 80, ocrRaw: 'ODO 152340' },
        file,
      );
      expect(lastUpdate).toMatchObject({
        odometerBeforeKm: 152340,
        distanceToEmptyBeforeKm: 80,
        ocrRawBefore: 'ODO 152340',
        status: PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
      });
    });

    it.each([
      ['ciro-fuel:car:04A2B3', '04a2b3', true],
      ['CIRO-FUEL:CAR:04a2b3', '04A2B3', true],
      ['04A2B3', '04A2B3', true],
      ['ciro-fuel:car:FFFFFF', '04A2B3', false],
    ])(
      'compares the QR %s with the tag %s -> %s',
      async (qr, nfcId, expected) => {
        carsService.findById.mockResolvedValue({ ...car, nfcId });
        repository.findByIdForDriver.mockResolvedValue(
          verification(PaymentVerificationStatus.NFC_SCANNED),
        );
        await service.uploadDashboardBefore(
          verificationId,
          driverId,
          { dashboardQrValue: qr },
          file,
        );
        expect(lastUpdate?.dashboardQrValue).toBe(qr);
        expect(lastUpdate?.dashboardQrMatchesCar).toBe(expected);
        expect(lastUpdate?.status).toBe(
          PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
        );
      },
    );

    it('never rejects on a QR mismatch', async () => {
      carsService.findById.mockResolvedValue({ ...car, nfcId: 'AAAA' });
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.NFC_SCANNED),
      );
      await expect(
        service.uploadDashboardBefore(
          verificationId,
          driverId,
          { dashboardQrValue: 'ciro-fuel:car:BBBB' },
          file,
        ),
      ).resolves.toBeDefined();
    });

    it('stores the pump raw text and the dashboard-after readings', async () => {
      await service.uploadPumpReading(
        verificationId,
        driverId,
        { ...pumpDto, ocrRaw: 'SALE 89.82' },
        file,
      );
      expect(lastUpdate?.ocrRawPump).toBe('SALE 89.82');

      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.PUMP_READING_CAPTURED),
      );
      await service.uploadDashboardAfter(
        verificationId,
        driverId,
        {
          currentTankLevelLiters: 45,
          odometerKm: 152342,
          distanceToEmptyKm: 610,
          ocrRaw: 'ODO 152342',
        },
        file,
      );
      expect(lastUpdate).toMatchObject({
        odometerAfterKm: 152342,
        distanceToEmptyAfterKm: 610,
        ocrRawAfter: 'ODO 152342',
      });
    });

    it('the response carries readings and never ocrRaw', async () => {
      const doc = verification(
        PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
        {
          odometerBeforeKm: 152340,
          distanceToEmptyBeforeKm: 80,
          dashboardQrValue: 'ciro-fuel:car:04A2',
          dashboardQrMatchesCar: true,
          ocrRawBefore: 'SECRET RAW',
          odometerAfterKm: 152342,
        },
      );
      const dto = await service.toResponse(doc);
      expect(dto.readings).toEqual({
        before: {
          odometerKm: 152340,
          distanceToEmptyKm: 80,
          dashboardQrValue: 'ciro-fuel:car:04A2',
          dashboardQrMatchesCar: true,
        },
        after: { odometerKm: 152342 },
      });
      expect(JSON.stringify(dto)).not.toContain('SECRET RAW');
    });
  });

  describe('session to transaction link (B-02)', () => {
    it('adds fuelTransaction once the session is accepted', async () => {
      ciroFuelTransactionsService.findByPaymentVerification.mockResolvedValue({
        _id: 'tx-1',
        status: 'failed',
        failureReason: 'insufficient_balance',
        amountPaid: 89.82,
      });
      const dto = await service.toResponse(
        verification(PaymentVerificationStatus.ACCEPTED),
      );
      expect(dto.fuelTransaction).toEqual({
        id: 'tx-1',
        status: 'failed',
        failureReason: 'insufficient_balance',
        amountPaid: 89.82,
      });
    });

    it('is absent before completion and does not query', async () => {
      const dto = await service.toResponse(
        verification(PaymentVerificationStatus.PUMP_READING_CAPTURED),
      );
      expect(dto.fuelTransaction).toBeUndefined();
      expect(
        ciroFuelTransactionsService.findByPaymentVerification,
      ).not.toHaveBeenCalled();
    });

    it('failureReason is null when the transaction has none', async () => {
      ciroFuelTransactionsService.findByPaymentVerification.mockResolvedValue({
        _id: 'tx-2',
        status: 'pending',
        amountPaid: 1,
      });
      const dto = await service.toResponse(
        verification(PaymentVerificationStatus.ACCEPTED),
      );
      expect(dto.fuelTransaction?.failureReason).toBeNull();
    });
  });

  describe('cancel (B-14)', () => {
    const open = () =>
      verification(PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING);

    it("cancels the driver's open session", async () => {
      repository.findByIdForDriver.mockResolvedValue(open());
      repository.cancelOpenForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.CANCELED),
      );
      const result = await service.cancel(verificationId, driverId);
      expect(result.status).toBe(PaymentVerificationStatus.CANCELED);
      expect(repository.cancelOpenForDriver).toHaveBeenCalledWith(
        verificationId,
        driverId,
      );
    });

    it('is idempotent for an already canceled session', async () => {
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.CANCELED),
      );
      const result = await service.cancel(verificationId, driverId);
      expect(result.status).toBe(PaymentVerificationStatus.CANCELED);
      expect(repository.cancelOpenForDriver).not.toHaveBeenCalled();
    });

    it.each([
      PaymentVerificationStatus.ACCEPTED,
      PaymentVerificationStatus.REJECTED,
    ])('answers 409 SESSION_COMPLETE for %s', async (status) => {
      repository.findByIdForDriver.mockResolvedValue(verification(status));
      repository.cancelOpenForDriver.mockResolvedValue(null);
      await expect(
        service.cancel(verificationId, driverId),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ error: 'FUEL_SESSION_COMPLETE' }),
      });
    });

    it('answers 410 for an expired session', async () => {
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.EXPIRED),
      );
      repository.cancelOpenForDriver.mockResolvedValue(null);
      await expect(
        service.cancel(verificationId, driverId),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ error: 'FUEL_SESSION_EXPIRED' }),
      });
    });

    it("answers 404 for someone else's session", async () => {
      repository.findByIdForDriver.mockResolvedValue(null);
      await expect(
        service.cancel(verificationId, driverId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.cancelOpenForDriver).not.toHaveBeenCalled();
    });
  });

  describe('owner wallet covers a full tank (B-15)', () => {
    // 60 L × 2.18 = 130.80 SAR = 13,080 halalas.
    const started = () => verification(PaymentVerificationStatus.NFC_SCANNED);

    it('is true when the balance covers it, and never returns the balance', async () => {
      walletService.findUserWallet.mockResolvedValue({
        balanceHalalas: 13_080,
      });
      const dto = await service.toStartResponse(started());
      expect(dto.ownerWalletCoversFullTank).toBe(true);
      expect(JSON.stringify(dto)).not.toContain('13080');
      expect(JSON.stringify(dto)).not.toContain('balance');
    });

    it('is false when it falls one halala short', async () => {
      walletService.findUserWallet.mockResolvedValue({
        balanceHalalas: 13_079,
      });
      const dto = await service.toStartResponse(started());
      expect(dto.ownerWalletCoversFullTank).toBe(false);
    });

    it('is false when the owner has no wallet yet', async () => {
      walletService.findUserWallet.mockResolvedValue(null);
      const dto = await service.toStartResponse(started());
      expect(dto.ownerWalletCoversFullTank).toBe(false);
    });

    it('is left out when prices are unavailable', async () => {
      fuelPricesService.getCurrent.mockResolvedValue(null);
      const dto = await service.toStartResponse(started());
      expect(dto).not.toHaveProperty('ownerWalletCoversFullTank');
    });

    it('is left out when the wallet lookup fails', async () => {
      walletService.findUserWallet.mockRejectedValue(new Error('down'));
      const dto = await service.toStartResponse(started());
      expect(dto).not.toHaveProperty('ownerWalletCoversFullTank');
    });

    it('is not on other responses', async () => {
      const dto = await service.toResponse(started());
      expect(dto).not.toHaveProperty('ownerWalletCoversFullTank');
    });
  });

  describe('rejection push (B-11)', () => {
    it('tells the owner when a session is rejected', async () => {
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.DASHBOARD_AFTER_FUELING, {
          fuelType: FuelTypes.DIESEL,
          unitPrice: 1.15,
          totalAmount: 47.38,
        }),
      );
      await service.complete(verificationId, driverId);
      expect(notifications.sessionRejected).toHaveBeenCalledTimes(1);
    });

    it('does not push for an accepted session', async () => {
      await service.complete(verificationId, driverId);
      expect(notifications.sessionRejected).not.toHaveBeenCalled();
    });
  });

  describe('my open session (B-13)', () => {
    it('asks the repository with the TTL cutoff', async () => {
      const open = verification(
        PaymentVerificationStatus.PUMP_READING_CAPTURED,
      );
      repository.findActiveForDriver.mockResolvedValue(open);
      await expect(service.findActiveForDriver(driverId)).resolves.toBe(open);
      const [, cutoff] = repository.findActiveForDriver.mock.calls[0] as [
        string,
        Date,
      ];
      expect(cutoff.getTime()).toBeLessThan(Date.now());
    });

    it('returns null when nothing is open', async () => {
      await expect(service.findActiveForDriver(driverId)).resolves.toBeNull();
    });
  });

  describe('stable error codes (B-09)', () => {
    const codeOf = async (p: Promise<unknown>) => {
      try {
        await p;
      } catch (e) {
        return (e as { getResponse: () => { error?: string } }).getResponse()
          .error;
      }
      return undefined;
    };

    it('start: not the car driver', async () => {
      carsService.findActiveByNfcId.mockResolvedValue({
        ...car,
        owner: new Types.ObjectId('507f1f77bcf86cd799439015'),
      });
      expect(await codeOf(service.start(driverId, startDto))).toBe(
        'FUEL_NOT_CAR_DRIVER',
      );
    });

    it('start: car incomplete', async () => {
      carsService.findActiveByNfcId.mockResolvedValue({
        ...car,
        fuelType: undefined,
      });
      expect(await codeOf(service.start(driverId, startDto))).toBe(
        'FUEL_CAR_INCOMPLETE',
      );
      carsService.findActiveByNfcId.mockResolvedValue({
        ...car,
        tankCapacity: 0,
      });
      expect(await codeOf(service.start(driverId, startDto))).toBe(
        'FUEL_CAR_INCOMPLETE',
      );
    });

    it('start: car already has an open session', async () => {
      repository.create.mockRejectedValue({ code: 11000 });
      expect(await codeOf(service.start(driverId, startDto))).toBe(
        'FUEL_CAR_SESSION_ACTIVE',
      );
    });

    it('steps: not found, expired, out of order, complete', async () => {
      repository.findByIdForDriver.mockResolvedValue(null);
      expect(await codeOf(service.get(verificationId, driverId))).toBe(
        'FUEL_NOT_FOUND',
      );
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.EXPIRED),
      );
      expect(
        await codeOf(
          service.assertStage(
            verificationId,
            driverId,
            PaymentVerificationStatus.NFC_SCANNED,
          ),
        ),
      ).toBe('FUEL_SESSION_EXPIRED');
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.PUMP_READING_CAPTURED),
      );
      expect(
        await codeOf(
          service.assertStage(
            verificationId,
            driverId,
            PaymentVerificationStatus.NFC_SCANNED,
          ),
        ),
      ).toBe('FUEL_STEP_OUT_OF_ORDER');
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.REJECTED),
      );
      expect(
        await codeOf(
          service.assertStage(
            verificationId,
            driverId,
            PaymentVerificationStatus.NFC_SCANNED,
          ),
        ),
      ).toBe('FUEL_SESSION_COMPLETE');
    });

    it('missing image and tank level too high', async () => {
      expect(
        await codeOf(
          service.uploadDashboardBefore(verificationId, driverId, {}),
        ),
      ).toBe('FUEL_IMAGE_INVALID');
      repository.findByIdForDriver.mockResolvedValue(
        verification(PaymentVerificationStatus.PUMP_READING_CAPTURED),
      );
      expect(
        await codeOf(
          service.uploadDashboardAfter(
            verificationId,
            driverId,
            { currentTankLevelLiters: 61 },
            file,
          ),
        ),
      ).toBe('FUEL_TANK_LEVEL_TOO_HIGH');
    });

    it('complete: prices unavailable', async () => {
      fuelPricesService.getCurrent.mockResolvedValue(null);
      expect(await codeOf(service.complete(verificationId, driverId))).toBe(
        'FUEL_PRICES_UNAVAILABLE',
      );
    });
  });

  describe('owner read access (B-16)', () => {
    const codeOf = async (p: Promise<unknown>) => {
      try {
        await p;
      } catch (e) {
        return (e as { getResponse: () => { error?: string } }).getResponse()
          .error;
      }
      return undefined;
    };

    it('the driver or the car owner can read the session', async () => {
      const v = verification(PaymentVerificationStatus.ACCEPTED);
      repository.findByIdForDriverOrOwner.mockResolvedValue(v);
      await expect(
        service.getForDriverOrOwner(verificationId, 'owner-id'),
      ).resolves.toBe(v);
      expect(repository.findByIdForDriverOrOwner).toHaveBeenCalledWith(
        verificationId,
        'owner-id',
      );
    });

    it('anyone else gets 404', async () => {
      repository.findByIdForDriverOrOwner.mockResolvedValue(null);
      expect(
        await codeOf(service.getForDriverOrOwner(verificationId, 'stranger')),
      ).toBe('FUEL_NOT_FOUND');
    });

    it('writes still need the driver: get() ignores the owner', async () => {
      repository.findByIdForDriver.mockResolvedValue(null);
      expect(await codeOf(service.get(verificationId, 'owner-id'))).toBe(
        'FUEL_NOT_FOUND',
      );
      expect(repository.findByIdForDriverOrOwner).not.toHaveBeenCalled();
    });
  });
});
