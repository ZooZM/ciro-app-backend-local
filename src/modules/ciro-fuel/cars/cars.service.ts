import {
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
import { toIdString } from '../mapper.utils';

export const CAR_NOT_FOUND = 'Car not found';
export const ONLY_MAIN_OWNER = 'Only the main owner can change this car';
export const DRIVER_NOT_ON_CAR = 'Driver is not assigned to this car';

@Injectable()
export class CarsService {
  constructor(
    private readonly carsRepository: CarsRepository,
    private readonly usersService: UsersService,
    private readonly carOwnershipsService: CarOwnershipsService,
  ) {}

  async create(createCarDto: CreateCarDto): Promise<Car> {
    const ownerExists = await this.usersService.exists(createCarDto.owner);

    if (!ownerExists) {
      throw new NotFoundException('Owner not found');
    }

    return this.carOwnershipsService.runInTransaction(async (session) => {
      const car = await this.carsRepository.create(createCarDto, session);
      await this.carOwnershipsService.createForNewCar(
        createCarDto.owner,
        toIdString(car._id),
        session,
      );
      return car;
    });
  }

  async findAllByOwnerId(id: string): Promise<Car[]> {
    const ownerExists = await this.usersService.exists(id);

    if (!ownerExists) {
      throw new NotFoundException('Owner not found');
    }

    return this.carsRepository.findAllByOwnerId(id);
  }

  findAllByDriverId(driverId: string): Promise<CarLean[]> {
    return this.carsRepository.findAllByDriverId(driverId);
  }

  async findActiveByNfcId(id: string): Promise<CarLean> {
    const car = await this.carsRepository.findActiveByNfcId(id);

    if (!car) {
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

  async exists(id: string): Promise<boolean> {
    return !!(await this.carsRepository.exists(id));
  }

  async updateOwned(
    id: string,
    userId: string,
    updateCarDto: UpdateCarDto,
  ): Promise<Car> {
    await this.assertMainOwner(id, userId);

    const car = await this.carsRepository.updateOwned(id, userId, updateCarDto);

    // The car was transferred between the check and the write.
    if (!car) {
      throw new ForbiddenException(ONLY_MAIN_OWNER);
    }

    return car;
  }

  async removeOwned(id: string, userId: string): Promise<Car> {
    await this.assertMainOwner(id, userId);

    return this.carOwnershipsService.runInTransaction(async (session) => {
      const car = await this.carsRepository.removeOwned(id, userId, session);

      if (!car) {
        throw new ForbiddenException(ONLY_MAIN_OWNER);
      }

      await this.carOwnershipsService.removeAllByCarId(id, session);

      return car;
    });
  }

  async removeDriver(
    id: string,
    userId: string,
    driverId: string,
  ): Promise<Car> {
    const car = await this.assertMainOwner(id, userId);

    if (!(car.drivers ?? []).some((driver) => toIdString(driver) === driverId)) {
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
    const car = await this.carsRepository.adminUpdate(id, adminUpdateCarDto);

    if (!car) {
      throw new NotFoundException(CAR_NOT_FOUND);
    }

    return car;
  }

  async adminRemove(id: string): Promise<Car> {
    return this.carOwnershipsService.runInTransaction(async (session) => {
      const car = await this.carsRepository.remove(id, session);

      if (!car) {
        throw new NotFoundException(CAR_NOT_FOUND);
      }

      await this.carOwnershipsService.removeAllByCarId(id, session);

      return car;
    });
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
    return this.carOwnershipsService.hasOwnership(
      userId,
      toIdString(car._id),
    );
  }
}
