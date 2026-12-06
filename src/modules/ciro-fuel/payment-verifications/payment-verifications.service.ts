import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { access, mkdir, unlink } from 'fs/promises';
import { basename, extname, join } from 'path';
import { Types } from 'mongoose';
import { CreatePaymentVerificationDto } from './dto/create-payment-verification.dto';
import { CreatePumpReadingDto } from './dto/create-pump-reading.dto';
import {
  EvidenceRow,
  PaymentVerificationsRepository,
} from './payment-verifications.repository';
import { PaymentVerificationRejectionReason } from './enum/payment-verification-rejection-reason.enum';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import {
  AWAITING_OWNER_REVIEW,
  CAR_OWNER_CHANGED,
  CIRO_FUEL_MANUAL_REVIEW_TTL_MS,
  CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS,
  DRIVER_NO_LONGER_ASSIGNED,
  EVIDENCE_PURGE_BATCH,
  EVIDENCE_RETENTION_MS,
  IMAGE_CONTENT_TYPES,
  IMAGE_FIELDS,
  ImageKind,
  IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES,
  MANUAL_REVIEW_ALREADY_DECIDED,
  MANUAL_REVIEW_EXPIRED,
  NOT_AWAITING_REVIEW,
  PAYMENT_VERIFICATION_NOT_FOUND,
  PAYMENT_VERIFICATION_UPLOAD_DIR,
  READINGS_REQUIRED,
  TANK_SPACE_TOLERANCE_RATIO,
} from './consts/payment-verification.constants';
import {
  ApproveManualReviewDto,
  RejectManualReviewDto,
  RequestManualReviewDto,
} from './dto/manual-review.dto';
import {
  manualReviewDecidedPush,
  manualReviewRequestedPush,
} from './manual-review.push';
import { PushService } from '../../notifications/push.service';
import { hasValidImageSignature } from './utils/image-signature.util';
import { toCents, toMilliUnits, totalCents } from '../common/money.util';
import type {
  PaymentVerification,
  PaymentVerificationDocument,
  PaymentVerificationLean,
} from './schemas/payment-verification.schema';
import { CarsService } from '../cars/cars.service';
import type { CarLean } from '../cars/schemas/car.schema';
import { FuelPricesService } from '../fuel-prices/fuel-prices.service';
import type { FuelPrices } from '../fuel-prices/schemas/fuel-prices.schema';
import { FuelTypes } from '../fuel-prices/enum/fuel-types-enum';
import { StationsService } from '../stations/stations.service';
import { CiroFuelTransactionsService } from '../ciro-fuel-transactions/ciro-fuel-transactions.service';
import { CreateDashboardAfterDto } from './dto/create-dashboard-after.dto';
import { toIdString } from '../mapper.utils';
import { rethrowDuplicateKey } from '../common/errors';
import type { CursorQuery, Page } from '../common/pagination';

/** The car's main owner, or one of its drivers. */
function canFuel(car: CarLean, driverId: string): boolean {
  return (
    toIdString(car.owner) === driverId ||
    (car.drivers ?? []).some((driver) => toIdString(driver) === driverId)
  );
}

function isInProgress(status: PaymentVerificationStatus | undefined): boolean {
  return (
    status !== undefined &&
    IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES.includes(status)
  );
}

/** Drops undefined values, so optional readings never overwrite stored ones. */
function definedOnly<T extends object>(changes: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(changes).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

@Injectable()
export class PaymentVerificationsService implements OnModuleInit {
  private readonly logger = new Logger(PaymentVerificationsService.name);

  constructor(
    private readonly paymentVerificationsRepository: PaymentVerificationsRepository,
    private readonly carsService: CarsService,
    private readonly stationsService: StationsService,
    private readonly fuelPricesService: FuelPricesService,
    private readonly ciroFuelTransactionsService: CiroFuelTransactionsService,
    private readonly pushService: PushService,
  ) {}

  /** Multer writes into this directory; create it once at boot. */
  async onModuleInit(): Promise<void> {
    await mkdir(PAYMENT_VERIFICATION_UPLOAD_DIR, { recursive: true });
  }

  async start(
    driverId: string,
    dto: CreatePaymentVerificationDto,
  ): Promise<PaymentVerificationDocument> {
    if (!Types.ObjectId.isValid(driverId)) {
      throw new BadRequestException('Invalid authenticated driver id');
    }

    // Both throw 404: no active car for the tag, no active station nearby.
    const [car, station] = await Promise.all([
      this.carsService.findActiveByNfcId(dto.nfcId),
      this.stationsService.findNearbyStation(dto.lng, dto.lat),
    ]);

    // Authorize first so unrelated drivers learn nothing about the car's setup.
    if (!canFuel(car, driverId)) {
      throw new ForbiddenException('Driver is not assigned to this car');
    }

    // Fail now, not after the driver has completed every step.
    if (!car.fuelType) {
      throw new ConflictException('Car fuel type is not configured');
    }
    if (!(car.tankCapacity > 0)) {
      throw new ConflictException('Car tank capacity is not configured');
    }

    // Free the car's slot if a previous session was abandoned, or its manual
    // review was not decided in time.
    await this.paymentVerificationsRepository.expireStaleForCar(
      car._id,
      this.cutoff(),
      new Date(),
    );

    try {
      return await this.paymentVerificationsRepository.create({
        carId: car._id,
        driverId,
        stationId: station._id,
        carFuelTypeSnapshot: car.fuelType,
        carTankCapacitySnapshot: car.tankCapacity,
        carOwnerIdSnapshot: toIdString(car.owner),
      });
    } catch (error) {
      rethrowDuplicateKey(
        error,
        'This car already has an active verification session',
      );
    }
  }

  async get(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument> {
    const verification =
      await this.paymentVerificationsRepository.findByIdForDriver(id, driverId);
    if (!verification) {
      throw new NotFoundException(PAYMENT_VERIFICATION_NOT_FOUND);
    }
    return verification;
  }

  /** The driver's sessions, newest first. */
  findPageForDriver(
    driverId: string,
    query: CursorQuery,
  ): Promise<Page<PaymentVerificationLean>> {
    return this.paymentVerificationsRepository.findPageForDriver(
      driverId,
      query,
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
    this.assertAtDriverStep(verification);
    if (verification.status !== expected) {
      throw new ConflictException('Payment verification step is out of order');
    }
    return verification;
  }

  /**
   * Switches the session to manual verification: the remaining photo steps
   * take photos without readings, and `complete` sends the photos to the car
   * owner. Allowed at any driver step; calling it again changes nothing.
   */
  async requestManualReview(
    id: string,
    driverId: string,
    dto: RequestManualReviewDto,
  ): Promise<PaymentVerificationDocument> {
    const updated =
      await this.paymentVerificationsRepository.markManualReviewRequested(
        id,
        driverId,
        dto.reason,
        this.cutoff(),
      );
    if (updated) return updated;

    const current = await this.get(id, driverId);
    const alreadyManual =
      current.manualReview &&
      (isInProgress(current.status) ||
        current.status === PaymentVerificationStatus.MANUAL_REVIEW_PENDING) &&
      !this.isExpired(current);
    if (alreadyManual) return current;
    this.assertAtDriverStep(current);
    throw new ConflictException('Payment verification changed; retry');
  }

  /** The owner's manual reviews still waiting for a decision, newest first. */
  findPendingReviewsForOwner(
    ownerId: string,
    query: CursorQuery,
  ): Promise<Page<PaymentVerificationLean>> {
    return this.paymentVerificationsRepository.findPendingReviewPageForOwner(
      ownerId,
      query,
      new Date(),
    );
  }

  /** A manual-verification session of one of the owner's cars. */
  async getReviewForOwner(
    id: string,
    ownerId: string,
  ): Promise<PaymentVerificationDocument> {
    const verification =
      await this.paymentVerificationsRepository.findManualReviewForOwner(
        id,
        ownerId,
      );
    if (!verification) {
      throw new NotFoundException(PAYMENT_VERIFICATION_NOT_FOUND);
    }
    return verification;
  }

  /**
   * The owner read the liters from the pump photo. Charges them at the
   * official price of the car's fuel type, like the automatic path.
   */
  async approveManualReview(
    id: string,
    ownerId: string,
    dto: ApproveManualReviewDto,
  ): Promise<PaymentVerificationDocument> {
    const verification = await this.getReviewForOwner(id, ownerId);
    if (
      verification.status === PaymentVerificationStatus.ACCEPTED &&
      verification.manualReview?.decidedAt
    ) {
      // A retried approval finishes a handoff that did not complete.
      await this.ciroFuelTransactionsService.createFromVerification(
        verification,
      );
      return verification;
    }
    this.assertAwaitingReview(verification);

    const { carFuelTypeSnapshot, carTankCapacitySnapshot } = verification;
    if (!carFuelTypeSnapshot || !carTankCapacitySnapshot) {
      throw new ConflictException('Car snapshots are missing');
    }
    if (dto.liters > carTankCapacitySnapshot) {
      throw new BadRequestException(
        `Liters cannot exceed the car tank capacity of ${carTankCapacitySnapshot} liters`,
      );
    }

    const [car, prices] = await Promise.all([
      this.carsService.findById(toIdString(verification.car)),
      // Uncached: this decides how much the owner is charged.
      this.fuelPricesService.getCurrentUncached(),
    ]);
    // The snapshot owner is charged, so it must still own the car.
    if (toIdString(car.owner) !== ownerId) {
      await this.paymentVerificationsRepository.expireManualReview(id);
      throw new ConflictException(CAR_OWNER_CHANGED);
    }
    const authoritativeUnitPrice = this.officialPrice(
      prices,
      carFuelTypeSnapshot,
    );

    const now = new Date();
    const updated =
      await this.paymentVerificationsRepository.decideManualReview(
        id,
        ownerId,
        now,
        {
          status: PaymentVerificationStatus.ACCEPTED,
          fuelType: carFuelTypeSnapshot,
          liters: dto.liters,
          authoritativeUnitPrice,
          calculatedTotalAmount:
            totalCents(dto.liters, authoritativeUnitPrice) / 100,
          rejectionReasons: [],
          completedAt: now,
          'manualReview.decidedAt': now,
          'manualReview.decidedBy': ownerId,
          'manualReview.approvedLiters': dto.liters,
        },
      );
    if (!updated) return this.failedDecision(id, ownerId);

    // If this fails, the payment sweep creates the transaction.
    await this.ciroFuelTransactionsService.createFromVerification(updated);
    await this.pushService.sendToUser(
      toIdString(updated.driver),
      manualReviewDecidedPush(updated, true),
    );
    return updated;
  }

  async rejectManualReview(
    id: string,
    ownerId: string,
    dto: RejectManualReviewDto,
  ): Promise<PaymentVerificationDocument> {
    const verification = await this.getReviewForOwner(id, ownerId);
    this.assertAwaitingReview(verification);

    const now = new Date();
    const updated =
      await this.paymentVerificationsRepository.decideManualReview(
        id,
        ownerId,
        now,
        {
          status: PaymentVerificationStatus.REJECTED,
          rejectionReasons: [
            PaymentVerificationRejectionReason.MANUAL_REVIEW_REJECTED,
          ],
          completedAt: now,
          'manualReview.decidedAt': now,
          'manualReview.decidedBy': ownerId,
          ...(dto.note ? { 'manualReview.note': dto.note } : {}),
        },
      );
    if (!updated) return this.failedDecision(id, ownerId);

    await this.pushService.sendToUser(
      toIdString(updated.driver),
      manualReviewDecidedPush(updated, false),
    );
    return updated;
  }

  async uploadDashboardBefore(
    id: string,
    driverId: string,
    file?: Express.Multer.File,
  ): Promise<PaymentVerificationDocument> {
    return this.withUploadedImage(file, (filename) =>
      this.advance(id, driverId, PaymentVerificationStatus.NFC_SCANNED, {
        carDashboardImageBefore: filename,
        status: PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
      }),
    );
  }

  async uploadPumpReading(
    id: string,
    driverId: string,
    dto: CreatePumpReadingDto,
    file?: Express.Multer.File,
  ): Promise<PaymentVerificationDocument> {
    return this.withUploadedImage(file, async (filename) => {
      const complete =
        dto.fuelType !== undefined &&
        dto.liters !== undefined &&
        dto.unitPrice !== undefined &&
        dto.totalAmount !== undefined;
      // Without readings only in manual mode; readings sent then are hints.
      if (!complete) await this.requireManualMode(id, driverId);

      return this.advance(
        id,
        driverId,
        PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
        {
          pumper_image: filename,
          ...definedOnly({
            fuelType: dto.fuelType,
            liters: dto.liters,
            unitPrice: dto.unitPrice,
            totalAmount: dto.totalAmount,
          }),
          status: PaymentVerificationStatus.PUMP_READING_CAPTURED,
        },
      );
    });
  }

  async uploadDashboardAfter(
    id: string,
    driverId: string,
    dto: CreateDashboardAfterDto,
    file?: Express.Multer.File,
  ): Promise<PaymentVerificationDocument> {
    const verification = await this.get(id, driverId);
    // Snapshotted at start, so no car fetch here.
    const tankCapacity = verification.carTankCapacitySnapshot;
    if (!tankCapacity) {
      throw new ConflictException('Car tank capacity is not configured');
    }
    const level = dto.currentTankLevelLiters;
    if (level === undefined && !verification.manualReview) {
      throw new BadRequestException(READINGS_REQUIRED);
    }
    if (level !== undefined && level > tankCapacity) {
      throw new BadRequestException(
        `Current tank level cannot exceed the car tank capacity of ${tankCapacity} liters`,
      );
    }

    return this.withUploadedImage(file, (filename) =>
      this.advance(
        id,
        driverId,
        PaymentVerificationStatus.PUMP_READING_CAPTURED,
        {
          carDashboardImageAfter: filename,
          ...definedOnly({ currentTankLevelLiters: level }),
          status: PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
        },
      ),
    );
  }

  async complete(
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument> {
    let verification =
      await this.paymentVerificationsRepository.findByIdForDriver(id, driverId);
    if (!verification) {
      throw new NotFoundException(PAYMENT_VERIFICATION_NOT_FOUND);
    }
    if (verification.status === PaymentVerificationStatus.ACCEPTED) {
      // A retried completion finishes a handoff that did not complete.
      await this.ciroFuelTransactionsService.createFromVerification(
        verification,
      );
      return verification;
    }
    if (
      verification.status === PaymentVerificationStatus.MANUAL_REVIEW_PENDING &&
      !this.isExpired(verification)
    ) {
      // A retried submission; the owner was already notified.
      return verification;
    }
    verification = await this.assertStage(
      id,
      driverId,
      PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
    );
    if (verification.manualReview) {
      return this.submitForManualReview(verification, id, driverId);
    }

    const {
      fuelType,
      liters,
      unitPrice,
      totalAmount,
      currentTankLevelLiters,
      carFuelTypeSnapshot,
      carTankCapacitySnapshot,
      carOwnerIdSnapshot,
    } = verification;
    if (
      !verification.carDashboardImageBefore ||
      !verification.pumper_image ||
      !verification.carDashboardImageAfter ||
      !fuelType ||
      liters === undefined ||
      unitPrice === undefined ||
      totalAmount === undefined ||
      currentTankLevelLiters === undefined ||
      !carFuelTypeSnapshot ||
      !carTankCapacitySnapshot ||
      !carOwnerIdSnapshot
    ) {
      throw new ConflictException('Required verification evidence is missing');
    }

    // The car and the prices throw when missing; the station is null.
    const [car, station, prices] = await Promise.all([
      this.carsService.findById(toIdString(verification.car)),
      // Uncached: these decide whether and how much the owner is charged.
      this.stationsService.findByIdUncached(toIdString(verification.station)),
      this.fuelPricesService.getCurrentUncached(),
    ]);
    if (!station) throw new NotFoundException('Station not found');

    await this.assertCarUnchanged(car, carOwnerIdSnapshot, id, driverId);
    const authoritativeUnitPrice = this.officialPrice(prices, fuelType);

    const stationFuelTypes = station.fuelTypes ?? [];
    const calculatedTotalCents = totalCents(liters, authoritativeUnitPrice);
    const calculatedTotalAmount = calculatedTotalCents / 100;
    const rejectionReasons: PaymentVerificationRejectionReason[] = [];

    if (fuelType !== carFuelTypeSnapshot) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.CAR_FUEL_TYPE_MISMATCH,
      );
    }
    if (!stationFuelTypes.includes(fuelType)) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.STATION_FUEL_TYPE_UNSUPPORTED,
      );
    }
    if (liters > carTankCapacitySnapshot) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.FUEL_VOLUME_EXCEEDS_TANK_CAPACITY,
      );
    }
    if (
      this.exceedsTankSpace(
        liters,
        carTankCapacitySnapshot,
        currentTankLevelLiters,
      )
    ) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.FUEL_VOLUME_EXCEEDS_TANK_SPACE,
      );
    }
    if (toMilliUnits(unitPrice) !== toMilliUnits(authoritativeUnitPrice)) {
      rejectionReasons.push(
        PaymentVerificationRejectionReason.UNIT_PRICE_MISMATCH,
      );
    }
    if (toCents(totalAmount) !== calculatedTotalCents) {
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
          stationFuelTypesSnapshot: [...stationFuelTypes],
          completedAt: new Date(),
          status: rejectionReasons.length
            ? PaymentVerificationStatus.REJECTED
            : PaymentVerificationStatus.ACCEPTED,
        },
        this.cutoff(),
      );
    if (updated) {
      // If this fails after acceptance, the payment sweep creates the
      // transaction (CiroFuelTransactionsService.sweep).
      if (updated.status === PaymentVerificationStatus.ACCEPTED) {
        await this.ciroFuelTransactionsService.createFromVerification(updated);
      }

      return updated;
    }

    return this.failedTransition(
      id,
      driverId,
      PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
    );
  }

  /**
   * Authenticated image access for the session's driver and the car owner
   * (who checks the photos in a manual review).
   */
  async getImage(
    id: string,
    userId: string,
    kind: string,
  ): Promise<{ path: string; contentType: string }> {
    if (!Object.hasOwn(IMAGE_FIELDS, kind)) {
      throw new BadRequestException('Unknown image type');
    }
    const verification =
      await this.paymentVerificationsRepository.findByIdForParticipant(
        id,
        userId,
      );
    if (!verification) {
      throw new NotFoundException(PAYMENT_VERIFICATION_NOT_FOUND);
    }
    const stored = verification[IMAGE_FIELDS[kind as ImageKind]];
    if (!stored) throw new NotFoundException('Image has not been uploaded yet');

    const path = this.imagePath(stored);
    const contentType = IMAGE_CONTENT_TYPES[extname(path).toLowerCase()];
    if (!contentType) throw new NotFoundException('Image not found');
    try {
      await access(path);
    } catch {
      throw new NotFoundException('Image not found');
    }
    return { path, contentType };
  }

  /**
   * Run by the maintenance job: expires abandoned sessions and undecided
   * manual reviews, then deletes the evidence of expired and rejected
   * sessions older than the retention.
   */
  async runMaintenance(): Promise<void> {
    const expired = await this.paymentVerificationsRepository.expireAllStale(
      this.cutoff(),
      new Date(),
    );
    const purged = await this.purgeOldEvidence();
    if (expired > 0 || purged > 0) {
      this.logger.log(
        `Maintenance: ${expired} session(s) expired, evidence of ${purged} deleted`,
      );
    }
  }

  private async purgeOldEvidence(): Promise<number> {
    const rows =
      await this.paymentVerificationsRepository.findWithEvidenceToPurge(
        new Date(Date.now() - EVIDENCE_RETENTION_MS),
        EVIDENCE_PURGE_BATCH,
      );

    const purged: Types.ObjectId[] = [];
    for (const row of rows) {
      if (await this.deleteEvidenceFiles(row)) purged.push(row._id);
    }
    await this.paymentVerificationsRepository.markImagesDeleted(purged);
    return purged.length;
  }

  /** False if a file could not be deleted; the row is retried next run. */
  private async deleteEvidenceFiles(row: EvidenceRow): Promise<boolean> {
    const names = Object.values(IMAGE_FIELDS)
      .map((field) => row[field])
      .filter((name): name is string => !!name);
    const results = await Promise.allSettled(
      names.map((name) => unlink(this.imagePath(name))),
    );
    const failure = results.find(
      (result): result is PromiseRejectedResult =>
        result.status === 'rejected' &&
        (result.reason as NodeJS.ErrnoException).code !== 'ENOENT',
    );
    if (failure) {
      this.logger.warn(
        `Could not delete evidence of verification ${row._id.toHexString()}: ${(failure.reason as Error).message}`,
      );
      return false;
    }
    return true;
  }

  /**
   * More fuel than the tank had room for: liters above the free space before
   * fueling, plus a tolerance of TANK_SPACE_TOLERANCE_RATIO of the capacity.
   * Compared in thousandths of a liter.
   */
  private exceedsTankSpace(
    liters: number,
    tankCapacity: number,
    levelBeforeFueling: number,
  ): boolean {
    const capacity = toMilliUnits(tankCapacity);
    const allowed =
      capacity -
      toMilliUnits(levelBeforeFueling) +
      Math.round(capacity * TANK_SPACE_TOLERANCE_RATIO);
    return toMilliUnits(liters) > allowed;
  }

  /**
   * Manual mode, last driver step: checks the photos and the car, then hands
   * the session to the car owner, who must decide within the review TTL.
   */
  private async submitForManualReview(
    verification: PaymentVerificationDocument,
    id: string,
    driverId: string,
  ): Promise<PaymentVerificationDocument> {
    const { carOwnerIdSnapshot } = verification;
    if (
      !verification.carDashboardImageBefore ||
      !verification.pumper_image ||
      !verification.carDashboardImageAfter ||
      !carOwnerIdSnapshot
    ) {
      throw new ConflictException('Required verification evidence is missing');
    }

    const car = await this.carsService.findById(toIdString(verification.car));
    await this.assertCarUnchanged(car, carOwnerIdSnapshot, id, driverId);

    const updated =
      await this.paymentVerificationsRepository.submitForManualReview(
        id,
        driverId,
        new Date(Date.now() + CIRO_FUEL_MANUAL_REVIEW_TTL_MS),
        this.cutoff(),
      );
    if (!updated) {
      return this.failedTransition(
        id,
        driverId,
        PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
      );
    }

    await this.pushService.sendToUser(
      carOwnerIdSnapshot,
      manualReviewRequestedPush(updated),
    );
    return updated;
  }

  /**
   * The snapshot owner is charged, so it must still own the car; a transfer
   * may also have removed this driver. Either ends the session.
   */
  private async assertCarUnchanged(
    car: CarLean,
    carOwnerIdSnapshot: string,
    id: string,
    driverId: string,
  ): Promise<void> {
    if (toIdString(car.owner) !== carOwnerIdSnapshot) {
      await this.expireSession(id, driverId);
      throw new ConflictException(CAR_OWNER_CHANGED);
    }
    if (!canFuel(car, driverId)) {
      await this.expireSession(id, driverId);
      throw new ForbiddenException(DRIVER_NO_LONGER_ASSIGNED);
    }
  }

  /** The official price per liter; 503 when it is not configured. */
  private officialPrice(prices: FuelPrices, fuelType: FuelTypes): number {
    const price = prices[fuelType];
    if (!Number.isFinite(price) || price <= 0) {
      throw new ServiceUnavailableException(
        'Fuel price is not configured for this fuel type',
      );
    }
    return price;
  }

  /** 400 unless the driver switched the session to manual verification. */
  private async requireManualMode(id: string, driverId: string): Promise<void> {
    const verification = await this.get(id, driverId);
    if (!verification.manualReview) {
      throw new BadRequestException(READINGS_REQUIRED);
    }
  }

  /** Throws unless the session is at a driver step and not idle too long. */
  private assertAtDriverStep(verification: PaymentVerificationDocument): void {
    const { status } = verification;
    if (
      status === PaymentVerificationStatus.ACCEPTED ||
      status === PaymentVerificationStatus.REJECTED
    ) {
      throw new ConflictException('Payment verification is already complete');
    }
    if (
      status === PaymentVerificationStatus.EXPIRED ||
      this.isExpired(verification)
    ) {
      throw new GoneException('Payment verification session expired');
    }
    if (status === PaymentVerificationStatus.MANUAL_REVIEW_PENDING) {
      throw new ConflictException(AWAITING_OWNER_REVIEW);
    }
  }

  /** Throws unless the owner can still decide this manual review. */
  private assertAwaitingReview(
    verification: PaymentVerificationDocument,
  ): void {
    const { status } = verification;
    if (
      status === PaymentVerificationStatus.ACCEPTED ||
      status === PaymentVerificationStatus.REJECTED
    ) {
      throw new ConflictException(MANUAL_REVIEW_ALREADY_DECIDED);
    }
    if (
      status === PaymentVerificationStatus.EXPIRED ||
      (status === PaymentVerificationStatus.MANUAL_REVIEW_PENDING &&
        this.isExpired(verification))
    ) {
      throw new GoneException(MANUAL_REVIEW_EXPIRED);
    }
    if (status !== PaymentVerificationStatus.MANUAL_REVIEW_PENDING) {
      throw new ConflictException(NOT_AWAITING_REVIEW);
    }
  }

  /** Explains why an owner's decision matched nothing. Always throws. */
  private async failedDecision(id: string, ownerId: string): Promise<never> {
    this.assertAwaitingReview(await this.getReviewForOwner(id, ownerId));
    throw new ConflictException('Payment verification changed; retry');
  }

  /** Ends an open session that can no longer complete; frees the car's slot. */
  private async expireSession(id: string, driverId: string): Promise<void> {
    await this.paymentVerificationsRepository.updateForDriverAtStatus(
      id,
      driverId,
      PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
      { status: PaymentVerificationStatus.EXPIRED },
      this.cutoff(),
    );
  }

  private async advance(
    id: string,
    driverId: string,
    expectedStatus: PaymentVerificationStatus,
    changes: Partial<PaymentVerification>,
  ): Promise<PaymentVerificationDocument> {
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
    throw new ConflictException('Payment verification changed; retry');
  }

  /**
   * Validates the uploaded file's contents, runs the handler with the stored
   * file name, and deletes the file from disk if anything fails so no
   * orphaned evidence is left behind. (UploadCleanupInterceptor covers
   * failures that happen before this runs, such as body validation; deleting
   * twice is harmless.)
   */
  private async withUploadedImage(
    file: Express.Multer.File | undefined,
    handler: (filename: string) => Promise<PaymentVerificationDocument>,
  ): Promise<PaymentVerificationDocument> {
    this.requireImage(file);
    try {
      const valid = await hasValidImageSignature(file.path, file.mimetype);
      if (!valid) {
        throw new BadRequestException(
          'File content does not match a supported image type',
        );
      }
      return await handler(file.filename);
    } catch (error) {
      await unlink(file.path).catch(() => undefined);
      throw error;
    }
  }

  /** `basename` strips any path components from a stored name. */
  private imagePath(stored: string): string {
    return join(PAYMENT_VERIFICATION_UPLOAD_DIR, basename(stored));
  }

  /** Sessions idle for longer than the TTL are expired. */
  private cutoff(): Date {
    return new Date(Date.now() - CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS);
  }

  /**
   * Driver steps expire after the idle TTL; a pending manual review at its
   * `expiresAt`. Terminal sessions are never "expired" here.
   */
  private isExpired(verification: PaymentVerificationDocument): boolean {
    if (
      verification.status === PaymentVerificationStatus.MANUAL_REVIEW_PENDING
    ) {
      const expiresAt = verification.manualReview?.expiresAt;
      return expiresAt ? expiresAt.getTime() <= Date.now() : false;
    }
    if (!isInProgress(verification.status)) return false;
    return verification.updatedAt
      ? verification.updatedAt.getTime() < this.cutoff().getTime()
      : false;
  }

  private requireImage(
    file?: Express.Multer.File,
  ): asserts file is Express.Multer.File {
    if (!file) throw new BadRequestException('Image file is required');
  }
}
