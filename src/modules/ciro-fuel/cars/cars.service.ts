import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { CarsRepository } from './cars.repository';
import { UsersService } from '../../users/users.service';
import { Car, CarLean } from './schemas/car.schema';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import { OwnerDriversService } from '../owner-drivers/owner-drivers.service';
import { toIdString } from '../mapper.utils';
import { CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS } from '../payment-verifications/consts/payment-verification.constants';

@Injectable()
export class CarsService {
  constructor(
    private readonly carsRepository: CarsRepository,
    private readonly usersService: UsersService,
    private readonly ownerDriversService: OwnerDriversService,
  ) {}

  async create(createCarDto: CreateCarDto): Promise<Car> {
    const ownerExists = await this.usersService.exists(createCarDto.owner);

    if (!ownerExists) {
      throw new NotFoundException('Owner not found');
    }

    try {
      return await this.carsRepository.create(createCarDto);
    } catch (error) {
      throw this.plateTaken(error);
    }
  }

  async findAllByOwnerId(id: string): Promise<Car[]> {
    const ownerExists = await this.usersService.exists(id);

    if (!ownerExists) {
      throw new NotFoundException('Owner not found');
    }

    return this.carsRepository.findAllByOwnerId(id);
  }

  /** Tag ids are compared trimmed and upper-case (B-10). */
  async findActiveByNfcId(id: string): Promise<CarLean> {
    const car = await this.carsRepository.findActiveByNfcId(
      (id ?? '').trim().toUpperCase(),
    );

    if (!car) {
      throw fuelException(
        NotFoundException,
        FuelErrorCode.CAR_NOT_FOUND,
        'Car not found',
      );
    }

    return car;
  }

  /** B-05 */
  findDriving(userId: string): Promise<CarLean[]> {
    return this.carsRepository.findDriving(userId);
  }

  /**
   * B-07: the owner removes a driver from one car. The driver stays on the
   * owner's driver list only while they still drive another of the owner's
   * cars.
   */
  async removeDriver(carId: string, driverId: string): Promise<Car> {
    const car = await this.findById(carId);
    const isDriver = (car.drivers ?? []).some(
      (d) => toIdString(d) === driverId,
    );
    if (!isDriver) {
      throw new NotFoundException('Driver is not assigned to this car');
    }

    const updated = await this.carsRepository.removeDriver(carId, driverId);
    if (!updated) {
      throw new NotFoundException('Car not found');
    }

    const ownerId = toIdString(car.owner);
    const others = await this.carsRepository.countDrivenByOwner(
      ownerId,
      driverId,
      carId,
    );
    if (others === 0) {
      try {
        await this.ownerDriversService.removeDriver(ownerId, driverId);
      } catch (error) {
        // Not on the list (an older car): nothing to remove.
        if (!(error instanceof NotFoundException)) throw error;
      }
    }
    return updated;
  }

  async findById(id: string): Promise<CarLean> {
    const car = await this.carsRepository.findById(id);

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    return car;
  }

  async exists(id: string): Promise<boolean> {
    return !!(await this.carsRepository.exists(id));
  }

  async update(id: string, updateCarDto: UpdateCarDto): Promise<Car> {
    let car: Car | null;
    try {
      car = await this.carsRepository.update(id, updateCarDto);
    } catch (error) {
      throw this.plateTaken(error);
    }

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    return car;
  }

  async remove(id: string): Promise<Car> {
    const notIdleSince = new Date(
      Date.now() - CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS,
    );
    if (await this.carsRepository.hasOpenSession(id, notIdleSince)) {
      throw fuelException(
        ConflictException,
        FuelErrorCode.CAR_SESSION_ACTIVE,
        'The car has a fueling session in progress',
      );
    }

    const car = await this.carsRepository.remove(id);

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    return car;
  }

  // ----------------admin----------------

  async adminUpdate(
    id: string,
    adminUpdateCarDto: AdminUpdateCarDto,
  ): Promise<Car> {
    let car: Car | null;
    try {
      car = await this.carsRepository.adminUpdate(id, adminUpdateCarDto);
    } catch (error) {
      throw this.plateTaken(error);
    }

    if (!car) {
      throw new NotFoundException('Car not found');
    }

    return car;
  }

  /** A duplicate key means another car has this plate; anything else passes. */
  private plateTaken(error: unknown): unknown {
    if (isDuplicateKeyError(error)) {
      const key = JSON.stringify(
        (error as { keyPattern?: unknown }).keyPattern,
      );
      if (!key || key.includes('plateKey') || key.includes('licensePlate')) {
        return fuelException(
          ConflictException,
          FuelErrorCode.PLATE_TAKEN,
          'A car with this plate already exists',
        );
      }
    }
    return error;
  }
}
