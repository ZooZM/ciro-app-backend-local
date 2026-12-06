import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { access, unlink } from 'fs/promises';
import { basename, extname, join } from 'path';
import { Types } from 'mongoose';
import { CreatePaymentVerificationDto } from './dto/create-payment-verification.dto';
import { CreatePumpReadingDto } from './dto/create-pump-reading.dto';
import { PaymentVerificationsRepository } from './payment-verifications.repository';
import { PaymentVerificationRejectionReason } from './enum/payment-verification-rejection-reason.enum';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import {
  IMAGE_CONTENT_TYPES,
  CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS,
  PAYMENT_VERIFICATION_UPLOAD_DIR,
} from './consts/payment-verification.constants';
import { hasValidImageSignature } from './utils/image-signature.util';
import { toCents, toMilliUnits, totalCents } from './utils/money.util';
import type {
  PaymentVerification,
  PaymentVerificationDocument,
} from './schemas/payment-verification.schema';
import { CarsService } from '../cars/cars.service';
import { FuelPricesService } from '../fuel-prices/fuel-prices.service';
import { StationsService } from '../stations/stations.service';
import { CiroFuelTransactionsService } from '../ciro-fuel-transactions/ciro-fuel-transactions.service';
import { CreateCiroFuelTransactionDto } from '../ciro-fuel-transactions/dto/create-ciro-fuel-transaction.dto';
import { CreateDashboardAfterDto } from './dto/create-dashboard-after.dto';
import { CreateDashboardBeforeDto } from './dto/create-dashboard-before.dto';
import { PaymentVerificationMapper } from './mapper/payment-verification.mapper';
import type { PaymentVerificationResponseDto } from './interface/payment-verification-response.dto';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';
import { WalletService } from '../../wallet/wallet.service';
import { FuelNotificationsService } from '../ciro-fuel-transactions/fuel-notifications.service';

const CAR_QR_PREFIX = 'ciro-fuel:car:';

const IMAGE_FIELDS = {
  'dashboard-before': 'carDashboardImageBefore',
  pump: 'pumper_image',
  'dashboard-after': 'carDashboardImageAfter',
} as const;
type ImageKind = keyof typeof IMAGE_FIELDS;

function referencedId(value: unknown): string {
  if (value instanceof Types.ObjectId) return value.toHexString();
  if (
    value &&
    typeof value === 'object' &&
    '_id' in value &&
    value._id instanceof Types.ObjectId
  ) {
    return value._id.toHexString();
  }
  throw new TypeError('Expected an ObjectId reference');
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

@Injectable()
export class PaymentVerificationsService {
  constructor(
    private readonly paymentVerificationsRepository: PaymentVerificationsRepository,
    private readonly carsService: CarsService,
    private readonly stationsService: StationsService,
    private readonly fuelPricesService: FuelPricesService,
    private readonly ciroFuelTransactionsService: CiroFuelTransactionsService,
    private readonly walletService: WalletService,
    private readonly notifications: FuelNotificationsService,
  ) {}

  async start(
    driverId: string,
    dto: CreatePaymentVerificationDto,
  ): Promise<PaymentVerificationDocument> {
    if (!Types.ObjectId.isValid(driverId)) {
      throw new BadRequestException('Invalid authenticated driver id');
    }

    const [car, station] = await Promise.all([
      this.carsService.findActiveByNfcId(dto.nfcId),
      this.stationsService.findNearbyStation(dto.lng, dto.lat),
    ]);

    if (!car) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.CAR_NOT_FOUND,
        'Car not found',
      );
    }
    if (!station) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NO_STATION_NEARBY,
        'No station exists near this location',
      );
    }

    // Authorize first so unrelated drivers learn nothing about the car's setup.
    const isOwner = referencedId(car.owner) === driverId;
    const isAssignedDriver = (car.drivers ?? []).some(
      (driver) => referencedId(driver) === driverId,
    );
    if (!isOwner && !isAssignedDriver) {
      throw fuelException(
        ForbiddenException,
        FuelErrorCode.NOT_CAR_DRIVER,
        'Driver is not assigned to this car',
      );
    }

    // Fail now, not after the driver has completed every step.
    if (!car.fuelType) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.CAR_INCOMPLETE,
        'Car fuel type is not configured',
      );
    }
    if (!(car.tankCapacity > 0)) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.CAR_INCOMPLETE,
        'Car tank capacity is not configured',
      );
    }

    // Free the car's slot if a previous session was abandoned.
    await this.paymentVerificationsRepository.expireStaleForCar(
      car._id,
      this.cutoff(),
    );

    try {
      return await this.paymentVerificationsRepository.create(
        car._id,
        driverId,
        station._id,
      );
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw fuelException(
          ConflictException,
          FuelErrorCode.CAR_SESSION_ACTIVE,
          'This car already has an active verification session',
        );
      }
      throw error;
    }
  }

  async get(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument> {
    this.validateId(id);
    const verification =
      await this.paymentVerificationsRepository.findByIdForDriver(id, driverId);
    if (!verification) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        'Payment verification not found',
      );
    }
    return verification;
  }

  /**
   * B-16: read access for the driver and for the car's owner. Everyone else
   * gets the same 404 as a missing session. Writes still go through [get].
   */
  async getForDriverOrOwner(
    id: string,
    userId: string,
  ): Promise<PaymentVerificationDocument> {
    this.validateId(id);
    const verification =
      await this.paymentVerificationsRepository.findByIdForDriverOrOwner(
        id,
        userId,
      );
    if (!verification) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.NOT_FOUND,
        'Payment verification not found',
      );
    }
    return verification;
  }

  /**
   * The caller's open session (non-final, not idle past the TTL), or null (B-13).
   */
  findActiveForDriver(
    driverId: string,
  ): Promise<PaymentVerificationDocument | null> {
    return this.paymentVerificationsRepository.findActiveForDriver(
      driverId,
      this.cutoff(),
    );
  }

  /**
   * B-15: the start response. Adds whether the owner's wallet covers a full
   * tank at the published price, so a driver can be warned before fueling.
   * Only the yes/no leaves the server, never the balance. Omitted when it
   * cannot be worked out (no price, no tank size).
   */
  async toStartResponse(
    verification: PaymentVerificationDocument,
  ): Promise<PaymentVerificationResponseDto> {
    const dto = await this.toResponse(verification);
    const covers = await this.ownerWalletCoversFullTank(verification);
    return covers === undefined
      ? dto
      : { ...dto, ownerWalletCoversFullTank: covers };
  }

  private async ownerWalletCoversFullTank(
    verification: PaymentVerificationDocument,
  ): Promise<boolean | undefined> {
    try {
      const [car, prices] = await Promise.all([
        this.carsService.findById(referencedId(verification.car)),
        this.fuelPricesService.getCurrent(),
      ]);
      if (!car || !prices || !car.fuelType || !(car.tankCapacity > 0)) {
        return undefined;
      }
      const unitPrice = prices[car.fuelType];
      if (!Number.isFinite(unitPrice) || unitPrice <= 0) return undefined;
      const fullTankCents = totalCents(car.tankCapacity, unitPrice);
      const wallet = await this.walletService.findUserWallet(
        referencedId(car.owner),
      );
      return (wallet?.balanceHalalas ?? 0) >= fullTankCents;
    } catch {
      return undefined;
    }
  }

  /** Response DTO with the linked fuel transaction when there is one (B-02). */
  async toResponse(
    verification: PaymentVerificationDocument,
  ): Promise<PaymentVerificationResponseDto> {
    if (verification.status !== PaymentVerificationStatus.ACCEPTED) {
      return PaymentVerificationMapper.toResponseDto(verification);
    }
    const transaction =
      await this.ciroFuelTransactionsService.findByPaymentVerification(
        verification._id.toString(),
      );
    return PaymentVerificationMapper.toResponseDto(
      verification,
      transaction
        ? {
            id: transaction._id,
            status: transaction.status,
            failureReason: transaction.failureReason ?? null,
            amountPaid: transaction.amountPaid,
          }
        : undefined,
    );
  }

  /**
   * Throws unless the session belongs to the driver, is at `expected`, and has
   * not expired. Used by the pre-upload guard and by failed-transition handling.
   */
  async assertStage(
    id: string,
    driverId: string,
    expected: PaymentVerificationStatus,
  ): Promise<PaymentVerificationDocument> {
    const verification = await this.get(id, driverId);

    if (
      verification.status === PaymentVerificationStatus.ACCEPTED ||
      verification.status === PaymentVerificationStatus.REJECTED
    ) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.SESSION_COMPLETE,
        'Payment verification is already complete',
      );
    }
    if (
      verification.status === PaymentVerificationStatus.EXPIRED ||
      this.isExpired(verification)
    ) {
      throw fuelException(
        GoneException,
        FuelErrorCode.SESSION_EXPIRED,
        'Payment verification session expired',
      );
    }
    if (verification.status !== expected) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.STEP_OUT_OF_ORDER,
        'Payment verification step is out of order',
      );
    }
    return verification;
  }

  /**
   * B-14: the driver abandons an open session. Already canceled is a no-op
   * (idempotent); accepted, rejected or expired sessions cannot be canceled.
   */
  async cancel(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument> {
    const verification = await this.get(id, driverId);
    if (verification.status === PaymentVerificationStatus.CANCELED) {
      return verification;
    }
    const canceled =
      await this.paymentVerificationsRepository.cancelOpenForDriver(
        id,
        driverId,
      );
    if (canceled) return canceled;
    const current = await this.get(id, driverId);
    if (current.status === PaymentVerificationStatus.CANCELED) return current;
    if (current.status === PaymentVerificationStatus.EXPIRED) {
      throw fuelException(
        GoneException,
        FuelErrorCode.SESSION_EXPIRED,
        'Payment verification session expired',
      );
    }
    throw fuelException(
      ConflictException,
      FuelErrorCode.SESSION_COMPLETE,
      'Payment verification is already complete',
    );
  }

  async uploadDashboardBefore(
    id: string,
    driverId: string,
    dto: CreateDashboardBeforeDto,
    file?: Express.Multer.File,
  ): Promise<PaymentVerificationDocument> {
    const readings: Partial<PaymentVerification> = {};
    if (dto.odometerKm !== undefined)
      readings.odometerBeforeKm = dto.odometerKm;
    if (dto.distanceToEmptyKm !== undefined) {
      readings.distanceToEmptyBeforeKm = dto.distanceToEmptyKm;
    }
    if (dto.ocrRaw !== undefined) readings.ocrRawBefore = dto.ocrRaw;
    if (dto.dashboardQrValue) {
      readings.dashboardQrValue = dto.dashboardQrValue;
      const verification = await this.get(id, driverId);
      const car = await this.carsService.findById(
        referencedId(verification.car),
      );
      readings.dashboardQrMatchesCar = this.qrMatchesCar(
        dto.dashboardQrValue,
        car.nfcId,
      );
    }
    return this.withUploadedImage(file, (url) =>
      this.advance(id, driverId, PaymentVerificationStatus.NFC_SCANNED, {
        ...readings,
        carDashboardImageBefore: url,
        status: PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
      }),
    );
  }

  /** A mismatch is audited, never rejected on (B-01). */
  private qrMatchesCar(qrValue: string, nfcId?: string): boolean {
    if (!nfcId) return false;
    const value = qrValue.trim();
    const stripped = value.toLowerCase().startsWith(CAR_QR_PREFIX)
      ? value.slice(CAR_QR_PREFIX.length)
      : value;
    return stripped.trim().toLowerCase() === nfcId.trim().toLowerCase();
  }

  async uploadPumpReading(
    id: string,
    driverId: string,
    dto: CreatePumpReadingDto,
    file?: Express.Multer.File,
  ): Promise<PaymentVerificationDocument> {
    return this.withUploadedImage(file, (url) =>
      this.advance(
        id,
        driverId,
        PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
        {
          pumper_image: url,
          ...(dto.ocrRaw !== undefined ? { ocrRawPump: dto.ocrRaw } : {}),
          fuelType: dto.fuelType,
          liters: dto.liters,
          unitPrice: dto.unitPrice,
          totalAmount: dto.totalAmount,
          status: PaymentVerificationStatus.PUMP_READING_CAPTURED,
        },
      ),
    );
  }

  async uploadDashboardAfter(
    id: string,
    driverId: string,
    dto: CreateDashboardAfterDto,
    file?: Express.Multer.File,
  ): Promise<PaymentVerificationDocument> {
    const verification = await this.get(id, driverId);
    const car = await this.carsService.findById(referencedId(verification.car));
    if (!car) throw new NotFoundException('Car not found');
    if (!(car.tankCapacity > 0)) {
      throw new ConflictException('Car tank capacity is not configured');
    }
    if (dto.currentTankLevelLiters > car.tankCapacity) {
      throw fuelException(
        BadRequestException,
        FuelErrorCode.TANK_LEVEL_TOO_HIGH,
        `Current tank level cannot exceed the car tank capacity of ${car.tankCapacity} liters`,
      );
    }

    return this.withUploadedImage(file, (url) =>
      this.advance(
        id,
        driverId,
        PaymentVerificationStatus.PUMP_READING_CAPTURED,
        {
          carDashboardImageAfter: url,
          currentTankLevelLiters: dto.currentTankLevelLiters,
          ...(dto.odometerKm !== undefined
            ? { odometerAfterKm: dto.odometerKm }
            : {}),
          ...(dto.distanceToEmptyKm !== undefined
            ? { distanceToEmptyAfterKm: dto.distanceToEmptyKm }
            : {}),
          ...(dto.ocrRaw !== undefined ? { ocrRawAfter: dto.ocrRaw } : {}),
          status: PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
        },
      ),
    );
  }

  async complete(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument> {
    this.validateId(id);
    let verification =
      await this.paymentVerificationsRepository.findByIdForDriver(id, driverId);
    if (!verification) {
      throw new NotFoundException('Payment verification not found');
    }
    if (verification.status === PaymentVerificationStatus.ACCEPTED) {
      await this.ensureFuelTransaction(verification, driverId);
      return verification;
    }
    verification = await this.assertStage(
      id,
      driverId,
      PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
    );

    if (
      !verification.carDashboardImageBefore ||
      !verification.pumper_image ||
      !verification.carDashboardImageAfter ||
      !verification.fuelType ||
      verification.liters === undefined ||
      verification.unitPrice === undefined ||
      verification.totalAmount === undefined
    ) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.EVIDENCE_MISSING,
        'Required verification evidence is missing',
      );
    }

    const [car, station, prices] = await Promise.all([
      this.carsService.findById(referencedId(verification.car)),
      this.stationsService.findById(referencedId(verification.station)),
      this.fuelPricesService.getCurrent(),
    ]);
    if (!car) throw new NotFoundException('Car not found');
    if (!station) throw new NotFoundException('Station not found');
    if (!prices) {
      throw fuelException(
        ServiceUnavailableException,
        FuelErrorCode.PRICES_UNAVAILABLE,
        'Fuel prices are unavailable',
      );
    }
    if (!(car.tankCapacity > 0)) {
      throw new ConflictException('Car tank capacity is not configured');
    }

    const authoritativeUnitPrice = prices[verification.fuelType];
    if (
      !Number.isFinite(authoritativeUnitPrice) ||
      authoritativeUnitPrice <= 0
    ) {
      throw fuelException(
        ServiceUnavailableException,
        FuelErrorCode.PRICES_UNAVAILABLE,
        'Fuel price is not configured for this fuel type',
      );
    }

    const stationFuelTypes = station.fuelTypes ?? [];
    const calculatedTotalCents = totalCents(
      verification.liters,
      authoritativeUnitPrice,
    );
    const calculatedTotalAmount = calculatedTotalCents / 100;
    const rejectionReasons: PaymentVerificationRejectionReason[] = [];

    if (verification.fuelType !== car.fuelType) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.CAR_FUEL_TYPE_MISMATCH,
      );
    }
    if (!stationFuelTypes.includes(verification.fuelType)) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.STATION_FUEL_TYPE_UNSUPPORTED,
      );
    }
    if (verification.liters > car.tankCapacity) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.FUEL_VOLUME_EXCEEDS_TANK_CAPACITY,
      );
    }
    if (
      toMilliUnits(verification.unitPrice) !==
      toMilliUnits(authoritativeUnitPrice)
    ) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.UNIT_PRICE_MISMATCH,
      );
    }
    if (toCents(verification.totalAmount) !== calculatedTotalCents) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.TOTAL_AMOUNT_MISMATCH,
      );
    }

    const updated =
      await this.paymentVerificationsRepository.updateForDriverAtStatus(
        id,
        driverId,
        PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
        {
          authoritativeUnitPrice,
          calculatedTotalAmount,
          rejectionReasons,
          carFuelTypeSnapshot: car.fuelType,
          carTankCapacitySnapshot: car.tankCapacity,
          carOwnerIdSnapshot: referencedId(car.owner),
          stationFuelTypesSnapshot: [...stationFuelTypes],
          completedAt: new Date(),
          status: rejectionReasons.length
            ? PaymentVerificationStatus.REJECTED
            : PaymentVerificationStatus.ACCEPTED,
        },
        this.cutoff(),
      );
    if (updated) {
      if (updated.status === PaymentVerificationStatus.ACCEPTED) {
        await this.ensureFuelTransaction(updated, driverId);
      } else if (updated.status === PaymentVerificationStatus.REJECTED) {
        await this.notifications.sessionRejected(updated);
      }

      return updated;
    }

    return this.failedTransition(
      id,
      driverId,
      PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
    );
  }

  private async ensureFuelTransaction(
    verification: PaymentVerificationDocument,
    driverId: string,
  ): Promise<void> {
    if (
      verification.calculatedTotalAmount === undefined ||
      verification.liters === undefined ||
      !verification.fuelType
    ) {
      throw new ConflictException(
        'Accepted payment verification is missing transaction details',
      );
    }

    let ownerId = verification.carOwnerIdSnapshot;
    if (!ownerId) {
      const car = await this.carsService.findById(
        referencedId(verification.car),
      );
      ownerId = referencedId(car.owner);
    }

    const newTransactionDto: CreateCiroFuelTransactionDto = {
      amountPaid: verification.calculatedTotalAmount,
      amountRefueled: verification.liters,
      station: referencedId(verification.station),
      car: referencedId(verification.car),
      driver: driverId,
      owner: ownerId,
      paymentVerification: verification._id.toString(),
      fuelType: verification.fuelType,
    };
    await this.ciroFuelTransactionsService.create(newTransactionDto);
  }

  /** Authenticated image access; resolves only files belonging to the caller's session. */
  async getImage(
    id: string,
    driverId: string,
    kind: string,
  ): Promise<{ path: string; contentType: string }> {
    if (!Object.prototype.hasOwnProperty.call(IMAGE_FIELDS, kind)) {
      throw new BadRequestException('Unknown image type');
    }
    const verification = await this.getForDriverOrOwner(id, driverId);
    const url = verification[IMAGE_FIELDS[kind as ImageKind]];
    if (!url) throw new NotFoundException('Image has not been uploaded yet');

    const filename = basename(url); // strips any path components
    const contentType = IMAGE_CONTENT_TYPES[extname(filename).toLowerCase()];
    const path = join(PAYMENT_VERIFICATION_UPLOAD_DIR, filename);
    if (!contentType) throw new NotFoundException('Image not found');
    try {
      await access(path);
    } catch {
      throw new NotFoundException('Image not found');
    }
    return { path, contentType };
  }

  private async advance(
    id: string,
    driverId: string,
    expectedStatus: PaymentVerificationStatus,
    changes: Partial<PaymentVerification>,
  ): Promise<PaymentVerificationDocument> {
    this.validateId(id);
    const updated =
      await this.paymentVerificationsRepository.updateForDriverAtStatus(
        id,
        driverId,
        expectedStatus,
        changes,
        this.cutoff(),
      );
    if (updated) return updated;
    return this.failedTransition(id, driverId, expectedStatus);
  }

  /** Explains why an atomic transition matched nothing. Always throws. */
  private async failedTransition(
    id: string,
    driverId: string,
    expected: PaymentVerificationStatus,
  ): Promise<never> {
    await this.assertStage(id, driverId, expected);
    throw fuelException(
      ConflictException,
      FuelErrorCode.SESSION_CHANGED,
      'Payment verification changed; retry',
    );
  }

  /**
   * Validates the uploaded file's contents, runs the handler, and deletes the
   * file from disk if anything fails so no orphaned evidence is left behind.
   * (UploadCleanupInterceptor covers failures that happen before this runs,
   * such as body validation; deleting twice is harmless.)
   */
  private async withUploadedImage(
    file: Express.Multer.File | undefined,
    handler: (url: string) => Promise<PaymentVerificationDocument>,
  ): Promise<PaymentVerificationDocument> {
    this.requireImage(file);
    try {
      const valid = await hasValidImageSignature(file.path, file.mimetype);
      if (!valid) {
        throw fuelException(
          BadRequestException,
          FuelErrorCode.IMAGE_INVALID,
          'File content does not match a supported image type',
        );
      }
      return await handler(this.imageUrl(file));
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw error;
    }
  }

  /** Sessions idle for longer than the TTL are expired. */
  private cutoff(): Date {
    return new Date(Date.now() - CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS);
  }

  private isExpired(verification: PaymentVerificationDocument): boolean {
    return verification.updatedAt
      ? verification.updatedAt.getTime() < this.cutoff().getTime()
      : false;
  }

  private validateId(id: string): void {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('Invalid payment verification id');
    }
  }

  private requireImage(
    file?: Express.Multer.File,
  ): asserts file is Express.Multer.File {
    if (!file) {
      throw fuelException(
        BadRequestException,
        FuelErrorCode.IMAGE_INVALID,
        'Image file is required',
      );
    }
  }

  private imageUrl(file: Express.Multer.File): string {
    return `/uploads/payment-verification/${file.filename}`;
  }
}
