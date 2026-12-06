import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { UsersService } from '../../users/users.service';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import { toIdString } from '../mapper.utils';
import { CreateOwnerDriversDto } from './dto/create-owner-drivers.dto';
import { OwnerDriversRepository } from './owner-drivers.repository';
import { OwnerDriversDocument } from './schemas/owner-drivers.schema';

export const OWNER_DRIVERS_NOT_FOUND = 'Owner drivers not found';
export const OWNER_DRIVERS_ALREADY_EXIST =
  'Owner drivers already exist for this owner';
export const OWNER_CANNOT_BE_DRIVER =
  'Owner cannot be one of their own drivers';
export const DUPLICATE_DRIVERS = 'Drivers must not contain duplicates';
export const DRIVER_NOT_ASSIGNED = 'Driver is not assigned to this owner';

/** Lower-cases hex ids so equal ids compare equal as strings. */
function normalizeId(id: string): string {
  return new Types.ObjectId(id).toHexString();
}

@Injectable()
export class OwnerDriversService {
  constructor(
    private readonly ownerDriversRepository: OwnerDriversRepository,
    private readonly usersService: UsersService,
  ) {}

  async create(
    createOwnerDriversDto: CreateOwnerDriversDto,
  ): Promise<OwnerDriversDocument> {
    const ownerId = normalizeId(createOwnerDriversDto.owner);
    const driverIds = (createOwnerDriversDto.drivers ?? []).map(normalizeId);

    if (new Set(driverIds).size !== driverIds.length) {
      throw new BadRequestException(DUPLICATE_DRIVERS);
    }
    if (driverIds.includes(ownerId)) {
      throw new BadRequestException(OWNER_CANNOT_BE_DRIVER);
    }

    await this.assertOwnerExists(ownerId);
    await this.assertDriversExist(driverIds);

    if (await this.ownerDriversRepository.existsByOwnerId(ownerId)) {
      throw new ConflictException(OWNER_DRIVERS_ALREADY_EXIST);
    }

    try {
      return await this.ownerDriversRepository.create(ownerId, driverIds);
    } catch (error) {
      // Lost a race with a concurrent create for the same owner.
      if (isDuplicateKeyError(error)) {
        throw new ConflictException(OWNER_DRIVERS_ALREADY_EXIST);
      }
      throw error;
    }
  }

  findAll(): Promise<OwnerDriversDocument[]> {
    return this.ownerDriversRepository.findAll();
  }

  async findOne(id: string): Promise<OwnerDriversDocument> {
    const ownerDrivers = await this.ownerDriversRepository.findById(id);

    if (!ownerDrivers) {
      throw new NotFoundException(OWNER_DRIVERS_NOT_FOUND);
    }

    return ownerDrivers;
  }

  async findByOwnerId(ownerId: string): Promise<OwnerDriversDocument> {
    const ownerDrivers =
      await this.ownerDriversRepository.findByOwnerId(ownerId);

    if (!ownerDrivers) {
      throw new NotFoundException(OWNER_DRIVERS_NOT_FOUND);
    }

    return ownerDrivers;
  }

  /**
   * Adds a driver to the owner's list (creating the list on first use).
   * Idempotent: adding a driver already in the list changes nothing.
   */
  async addDriver(
    ownerId: string,
    driverId: string,
  ): Promise<OwnerDriversDocument> {
    const owner = normalizeId(ownerId);
    const driver = normalizeId(driverId);

    if (owner === driver) {
      throw new BadRequestException(OWNER_CANNOT_BE_DRIVER);
    }

    await this.assertOwnerExists(owner);
    await this.assertDriversExist([driver]);

    return this.ownerDriversRepository.addDriver(owner, driver);
  }

  /** Driver ids of the owner's list; empty when the owner has none yet. */
  async findDriverIds(ownerId: string): Promise<string[]> {
    const ownerDrivers =
      await this.ownerDriversRepository.findByOwnerId(ownerId);
    return (ownerDrivers?.drivers ?? []).map(toIdString);
  }

  /** Ids of the owners whose lists include this driver. */
  async findOwnerIds(driverId: string): Promise<string[]> {
    const lists = await this.ownerDriversRepository.findAllByDriverId(driverId);
    return lists.map((list) => toIdString(list.owner));
  }

  /**
   * Removes the driver from the owner's list and from every car the owner
   * owns, in one transaction, so a removed driver can no longer pay.
   */
  async removeDriver(
    ownerId: string,
    driverId: string,
  ): Promise<OwnerDriversDocument> {
    const owner = normalizeId(ownerId);
    const driver = normalizeId(driverId);
    const ownerDrivers = await this.findByOwnerId(owner);

    if (!ownerDrivers.drivers.some((id) => toIdString(id) === driver)) {
      throw new NotFoundException(DRIVER_NOT_ASSIGNED);
    }

    return this.ownerDriversRepository.runInTransaction(async (session) => {
      const updated = await this.ownerDriversRepository.removeDriver(
        owner,
        driver,
        session,
      );

      if (!updated) {
        throw new NotFoundException(OWNER_DRIVERS_NOT_FOUND);
      }

      await this.ownerDriversRepository.pullDriversFromOwnerCars(
        owner,
        [driver],
        session,
      );

      return updated;
    });
  }

  /** Deletes a whole list and takes its drivers off the owner's cars. */
  async remove(id: string): Promise<OwnerDriversDocument> {
    return this.ownerDriversRepository.runInTransaction(async (session) => {
      const ownerDrivers = await this.ownerDriversRepository.delete(
        id,
        session,
      );

      if (!ownerDrivers) {
        throw new NotFoundException(OWNER_DRIVERS_NOT_FOUND);
      }

      await this.ownerDriversRepository.pullDriversFromOwnerCars(
        toIdString(ownerDrivers.owner),
        ownerDrivers.drivers.map(toIdString),
        session,
      );

      return ownerDrivers;
    });
  }

  private async assertOwnerExists(ownerId: string): Promise<void> {
    if (!(await this.usersService.exists(ownerId))) {
      throw new NotFoundException('Owner not found');
    }
  }

  private async assertDriversExist(driverIds: string[]): Promise<void> {
    const results = await Promise.all(
      driverIds.map((driverId) => this.usersService.exists(driverId)),
    );
    const missing = driverIds.filter((_, index) => !results[index]);

    if (missing.length === 1 && driverIds.length === 1) {
      throw new NotFoundException('Driver not found');
    }
    if (missing.length > 0) {
      throw new NotFoundException(`Drivers not found: ${missing.join(', ')}`);
    }
  }
}
