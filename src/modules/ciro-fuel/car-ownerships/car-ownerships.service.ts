import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClientSession } from 'mongoose';
import { toIdString } from '../mapper.utils';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import { CarOwnershipsRepository } from './car-ownerships.repository';
import { UsersService } from '../../users/users.service';
import {
  CarOwnership,
  DEFAULT_OWNERSHIP_CATEGORY,
} from './schema/car-ownership.schema';

@Injectable()
export class CarOwnershipsService {
  constructor(
    private readonly carOwnershipsRepository: CarOwnershipsRepository,
    private readonly usersService: UsersService,
  ) {}

  async create(
    createCarOwnershipDto: CreateCarOwnershipDto,
  ): Promise<CarOwnership> {
    const existingUser = await this.usersService.exists(
      createCarOwnershipDto.owner,
    );

    if (!existingUser) {
      throw new NotFoundException('Owner not found');
    }

    const existingCar = await this.carOwnershipsRepository.carExists(
      createCarOwnershipDto.car,
    );

    if (!existingCar) {
      throw new NotFoundException('Car not found');
    }

    return this.carOwnershipsRepository.create(createCarOwnershipDto);
  }

  runInTransaction<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.carOwnershipsRepository.runInTransaction(fn);
  }

  /** For a car that was just created, so owner and car are known to exist. */
  async createForNewCar(
    ownerId: string,
    carId: string,
    session: ClientSession,
  ): Promise<void> {
    await this.carOwnershipsRepository.create(
      { owner: ownerId, car: carId, category: DEFAULT_OWNERSHIP_CATEGORY },
      session,
    );
  }

  async findAllByOwnerId(ownerId: string): Promise<CarOwnership[]> {
    return this.carOwnershipsRepository.findAllByOwnerId(ownerId);
  }

  hasOwnership(ownerId: string, carId: string): Promise<boolean> {
    return this.carOwnershipsRepository.existsForOwnerAndCar(ownerId, carId);
  }

  async findById(id: string): Promise<CarOwnership> {
    const ownership = await this.carOwnershipsRepository.findById(id);

    if (!ownership) {
      throw new NotFoundException('Ownership not found');
    }

    return ownership;
  }

  async updateOwned(
    id: string,
    ownerId: string,
    updateCarOwnershipDto: UpdateCarOwnershipDto,
  ): Promise<CarOwnership> {
    const updatedOwnership = await this.carOwnershipsRepository.updateOwned(
      id,
      ownerId,
      updateCarOwnershipDto,
    );

    // Same answer for "missing" and "someone else's", so ids are not probeable.
    if (updatedOwnership === null) {
      throw new NotFoundException('Ownership not found');
    }

    return updatedOwnership;
  }

  async removeOwned(id: string, ownerId: string): Promise<CarOwnership> {
    return this.runInTransaction(async (session) => {
      const ownership = await this.carOwnershipsRepository.findOwned(
        id,
        ownerId,
        session,
      );
      return this.deleteUnlessProtected(ownership, session);
    });
  }

  async remove(id: string): Promise<CarOwnership> {
    return this.runInTransaction(async (session) => {
      const ownership = await this.carOwnershipsRepository.findById(
        id,
        session,
      );
      return this.deleteUnlessProtected(ownership, session);
    });
  }

  /** Moves main ownership (`Car.owner`); only the current main owner may. */
  async transferMainOwnership(
    carId: string,
    requesterId: string,
    newOwnerId: string,
  ): Promise<CarOwnership> {
    const currentOwnerId =
      await this.carOwnershipsRepository.findCarOwnerId(carId);

    // Checked outside the transaction; changeCarOwner re-checks the owner.
    if (!currentOwnerId) {
      throw new NotFoundException('Car not found');
    }

    if (currentOwnerId !== requesterId) {
      throw new ForbiddenException(
        'Only the main owner can transfer this car',
      );
    }

    const targetOwnerId = newOwnerId.toLowerCase();

    if (targetOwnerId === currentOwnerId) {
      throw new ConflictException('User is already the main owner');
    }

    if (!(await this.usersService.exists(targetOwnerId))) {
      throw new NotFoundException('New owner not found');
    }

    return this.runInTransaction(async (session) => {
      const changed = await this.carOwnershipsRepository.changeCarOwner(
        carId,
        currentOwnerId,
        targetOwnerId,
        session,
      );

      if (!changed) {
        throw new ConflictException('Car ownership changed, try again');
      }

      const ownership = await this.carOwnershipsRepository.findOrCreate(
        targetOwnerId,
        carId,
        DEFAULT_OWNERSHIP_CATEGORY,
        session,
      );
      await this.carOwnershipsRepository.deleteAllByCarAndOwner(
        carId,
        currentOwnerId,
        session,
      );

      return ownership;
    });
  }

  async removeAllByCarId(
    carId: string,
    session: ClientSession,
  ): Promise<void> {
    await this.carOwnershipsRepository.deleteAllByCarId(carId, session);
  }

  /**
   * The main owner's record only moves by transfer, and a car keeps at least
   * one ownership. Deleting the car removes them all.
   */
  private async deleteUnlessProtected(
    ownership: CarOwnership | null,
    session: ClientSession,
  ): Promise<CarOwnership> {
    if (!ownership) {
      throw new NotFoundException('Ownership not found');
    }

    const carId = toIdString(ownership.car);
    const mainOwnerId = await this.carOwnershipsRepository.lockCarAndFindOwnerId(
      carId,
      session,
    );

    if (toIdString(ownership.owner) === mainOwnerId) {
      throw new ConflictException(
        'The main ownership cannot be deleted, only transferred',
      );
    }

    const count = await this.carOwnershipsRepository.countByCarId(
      carId,
      session,
    );

    if (count <= 1) {
      throw new ConflictException("Cannot delete the car's only ownership");
    }

    const deleted = await this.carOwnershipsRepository.delete(
      toIdString(ownership._id),
      session,
    );

    if (!deleted) {
      throw new NotFoundException('Ownership not found');
    }

    return deleted;
  }
}
