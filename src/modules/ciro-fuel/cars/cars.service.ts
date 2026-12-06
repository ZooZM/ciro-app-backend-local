import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { CarsRepository } from './cars.repository';
import { UsersService } from '../../users/users.service';
import { Car, CarLean } from './schemas/car.schema';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { CarOwnershipsService } from '../car-ownerships/car-ownerships.service';
import { CarModelImagesService } from '../car-model-images/car-model-images.service';
import { toIdString } from '../mapper.utils';
import { CursorQuery, Page } from '../common/pagination';
import { rethrowDuplicateKey } from '../common/errors';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import {
  CAR_ALREADY_EXISTS,
  CAR_NOT_FOUND,
  DRIVER_NOT_ON_CAR,
  GPS_ID_TAKEN,
  LICENSE_PLATE_TAKEN,
  NFC_ID_TAKEN,
  ONLY_MAIN_OWNER,
} from './consts/car.constants';

export { CAR_NOT_FOUND, DRIVER_NOT_ON_CAR, ONLY_MAIN_OWNER };

/** Unique car fields and the 409 message for each. */
const UNIQUE_FIELD_MESSAGES: [field: string, message: string][] = [
  ['licensePlate', LICENSE_PLATE_TAKEN],
  ['nfcId', NFC_ID_TAKEN],
  ['gpsId', GPS_ID_TAKEN],
];

/** A duplicate-key error becomes a 409 naming the field; others rethrow. */
function rethrowCarConflict(error: unknown): never {
  for (const [field, message] of UNIQUE_FIELD_MESSAGES) {
    if (isDuplicateKeyError(error, field)) {
      throw new ConflictException(message);
    }
  }
  rethrowDuplicateKey(error, CAR_ALREADY_EXISTS);
}

@Injectable()
export class CarsService {
  constructor(
    private readonly carsRepository: CarsRepository,
    private readonly usersService: UsersService,
    private readonly carOwnershipsService: CarOwnershipsService,
    private readonly carModelImagesService: CarModelImagesService,
  ) {}

  /** The car gets its model's shared image, created for a new model. */
  async create(createCarDto: CreateCarDto): Promise<Car> {
    const ownerExists = await this.usersService.exists(createCarDto.owner);

    if (!ownerExists) {
      throw new NotFoundException('Owner not found');
    }

    // Outside the transaction: a new model generates its image once.
    const image = await this.carModelImagesService.getImageFor(
      createCarDto.brand,
      createCarDto.model,
    );

    try {
      return await this.carOwnershipsService.runInTransaction(
        async (session) => {
          const car = await this.carsRepository.create(
            { ...createCarDto, image },
            session,
          );
          await this.carOwnershipsService.createForNewCar(
            createCarDto.owner,
            toIdString(car._id),
            session,
          );
          return car;
        },
      );
    } catch (error) {
      rethrowCarConflict(error);
    }
  }

  /** The caller's own cars. The JWT already proves the user exists. */
  findPageByOwnerId(
    ownerId: string,
    query: CursorQuery,
  ): Promise<Page<CarLean>> {
    return this.carsRepository.findPageByOwnerId(ownerId, query);
  }

  /** Admin view of any owner's cars: 404 when the owner does not exist. */
  async adminFindPageByOwnerId(
    ownerId: string,
    query: CursorQuery,
  ): Promise<Page<CarLean>> {
    const ownerExists = await this.usersService.exists(ownerId);

    if (!ownerExists) {
      throw new NotFoundException('Owner not found');
    }

    return this.carsRepository.findPageByOwnerId(ownerId, query);
  }

  findPageByDriverId(
    driverId: string,
    query: CursorQuery,
  ): Promise<Page<CarLean>> {
    return this.carsRepository.findPageByDriverId(driverId, query);
  }

  async findActiveByNfcId(id: string): Promise<CarLean> {
    const car = await this.carsRepository.findActiveByNfcId(id);

    if (!car) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    return car;
  }

  /**
   * The active car behind a QR code, for its main owner, a co-owner or a
   * driver. Anyone else gets 404, so a scanned code reveals nothing.
   */
  async findViewableByNfcId(nfcId: string, userId: string): Promise<CarLean> {
    const car = await this.findActiveByNfcId(nfcId);

    if (!(await this.canView(car, userId))) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    return car;
  }

  async findById(id: string): Promise<CarLean> {
    const car = await this.carsRepository.findById(id);

    if (!car) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    return car;
  }

  /** The main owner, a co-owner or a driver of the car; anyone else gets 404. */
  async findViewable(id: string, userId: string): Promise<CarLean> {
    const car = await this.findById(id);

    if (!(await this.canView(car, userId))) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    return car;
  }

  async updateOwned(
    id: string,
    userId: string,
    updateCarDto: UpdateCarDto,
  ): Promise<Car> {
    const current = await this.assertMainOwner(id, userId);
    const changes = await this.withModelImage(updateCarDto, current);

    let car: Car | null;
    try {
      car = await this.carsRepository.updateOwned(id, userId, changes);
    } catch (error) {
      rethrowCarConflict(error);
    }

    // The car was transferred between the check and the write.
    if (!car) {
      throw new ForbiddenException(ONLY_MAIN_OWNER);
    }

    return car;
  }

  /** Deletes the car with its ownerships and open driver invitations. */
  async removeOwned(id: string, userId: string): Promise<Car> {
    await this.assertMainOwner(id, userId);

    return this.carOwnershipsService.runInTransaction(async (session) => {
      const car = await this.carsRepository.removeOwned(id, userId, session);

      if (!car) {
        throw new ForbiddenException(ONLY_MAIN_OWNER);
      }

      await this.carOwnershipsService.removeCarDependents(id, session);

      return car;
    });
  }

  async removeDriver(
    id: string,
    userId: string,
    driverId: string,
  ): Promise<Car> {
    const car = await this.assertMainOwner(id, userId);

    if (
      !(car.drivers ?? []).some((driver) => toIdString(driver) === driverId)
    ) {
      throw new NotFoundException(DRIVER_NOT_ON_CAR);
    }

    const updated = await this.carsRepository.removeDriver(
      id,
      userId,
      driverId,
    );

    if (!updated) {
      throw new ForbiddenException(ONLY_MAIN_OWNER);
    }

    return updated;
  }

  // ----------------admin----------------

  async adminUpdate(
    id: string,
    adminUpdateCarDto: AdminUpdateCarDto,
  ): Promise<Car> {
    // The current car supplies the brand or model the update leaves unchanged.
    const changes = await this.withModelImage(adminUpdateCarDto, () =>
      this.findById(id),
    );

    let car: Car | null;
    try {
      car = await this.carsRepository.adminUpdate(id, changes);
    } catch (error) {
      rethrowCarConflict(error);
    }

    if (!car) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    return car;
  }

  /** Deletes the car with its ownerships and open driver invitations. */
  async adminRemove(id: string): Promise<Car> {
    return this.carOwnershipsService.runInTransaction(async (session) => {
      const car = await this.carsRepository.remove(id, session);

      if (!car) {
        throw new NotFoundException(CAR_NOT_FOUND);
      }

      await this.carOwnershipsService.removeCarDependents(id, session);

      return car;
    });
  }

  /**
   * A changed brand or model brings that brand and model's image along.
   * `current` is the car before the update, or a loader for it.
   */
  private async withModelImage<T extends { brand?: string; model?: string }>(
    changes: T,
    current: CarLean | (() => Promise<CarLean>),
  ): Promise<T & { image?: string }> {
    if (changes.brand === undefined && changes.model === undefined) {
      return changes;
    }
    const car = typeof current === 'function' ? await current() : current;
    const image = await this.carModelImagesService.getImageFor(
      changes.brand ?? car.brand,
      changes.model ?? car.model,
    );
    return { ...changes, image };
  }

  // ----------------access----------------

  /** 404 for strangers (ids are not probeable), 403 for co-owners and drivers. */
  private async assertMainOwner(id: string, userId: string): Promise<CarLean> {
    const car = await this.findById(id);

    if (toIdString(car.owner) === userId) {
      return car;
    }

    if (await this.canView(car, userId)) {
      throw new ForbiddenException(ONLY_MAIN_OWNER);
    }

    throw new NotFoundException(CAR_NOT_FOUND);
  }

  private async canView(car: CarLean, userId: string): Promise<boolean> {
    if (toIdString(car.owner) === userId) return true;
    if ((car.drivers ?? []).some((driver) => toIdString(driver) === userId)) {
      return true;
    }
    return this.carOwnershipsService.hasOwnership(userId, toIdString(car._id));
  }
}
