import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CarsService } from '../cars/cars.service';
import { OwnerDriversService } from '../owner-drivers/owner-drivers.service';
import { UsersService } from '../../users/users.service';
import { DriverInvitationsRepository } from './driver-invitations.repository';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';
import { DriverInvitation } from './schemas/driver-invitation.schema';

describe('DriverInvitationsService', () => {
  let service: DriverInvitationsService;
  let driverInvitationsRepository: {
    create: jest.Mock;
    findAll: jest.Mock;
    findAllByOwnerId: jest.Mock;
    findAllByDriverId: jest.Mock;
    findById: jest.Mock;
    delete: jest.Mock;
    acceptInvitation: jest.Mock;
    rejectInvitation: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  let carsService: { findById: jest.Mock };
  let ownerDriversService: { addDriver: jest.Mock };

  const id = '507f1f77bcf86cd799439099';
  const ownerId = '507f1f77bcf86cd799439011';
  const driverId = '507f191e810c19729de860ea';
  const strangerId = '507f1f77bcf86cd799439031';
  const carId = '507f1f77bcf86cd799439012';
  const createDto: CreateDriverInvitationDto = { driver: driverId, car: carId };
  const now = new Date('2026-01-01T00:00:00.000Z');
  const invitation: DriverInvitation = {
    _id: new Types.ObjectId(id),
    owner: new Types.ObjectId(ownerId),
    driver: new Types.ObjectId(driverId),
    car: new Types.ObjectId(carId),
    status: DriverInvitationStatus.SENT,
    createdAt: now,
    updatedAt: now,
  };
  const car = {
    _id: new Types.ObjectId(carId),
    owner: new Types.ObjectId(ownerId),
    drivers: [] as Types.ObjectId[],
  };

  beforeEach(async () => {
    driverInvitationsRepository = {
      create: jest.fn(),
      findAll: jest.fn(),
      findAllByOwnerId: jest.fn(),
      findAllByDriverId: jest.fn(),
      findById: jest.fn(),
      delete: jest.fn(),
      acceptInvitation: jest.fn(),
      rejectInvitation: jest.fn(),
    };
    usersService = { exists: jest.fn().mockResolvedValue(true) };
    carsService = { findById: jest.fn().mockResolvedValue(car) };
    ownerDriversService = { addDriver: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DriverInvitationsService,
        {
          provide: DriverInvitationsRepository,
          useValue: driverInvitationsRepository,
        },
        { provide: UsersService, useValue: usersService },
        { provide: CarsService, useValue: carsService },
        { provide: OwnerDriversService, useValue: ownerDriversService },
      ],
    }).compile();

    service = module.get<DriverInvitationsService>(DriverInvitationsService);
  });

  describe('create', () => {
    it("invites a driver to the caller's car", async () => {
      driverInvitationsRepository.create.mockResolvedValue(invitation);

      await expect(service.create(ownerId, createDto)).resolves.toBe(
        invitation,
      );
      expect(usersService.exists).toHaveBeenCalledWith(driverId);
      expect(carsService.findById).toHaveBeenCalledWith(carId);
      expect(driverInvitationsRepository.create).toHaveBeenCalledWith(
        ownerId,
        createDto,
      );
    });

    it('rejects inviting yourself', async () => {
      await expect(
        service.create(driverId, createDto),
      ).rejects.toThrow(BadRequestException);
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects when the driver does not exist', async () => {
      usersService.exists.mockResolvedValue(false);

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        new NotFoundException('Driver not found'),
      );
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects anyone but the main owner', async () => {
      await expect(service.create(strangerId, createDto)).rejects.toThrow(
        ForbiddenException,
      );
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects a driver already on the car', async () => {
      carsService.findById.mockResolvedValue({
        ...car,
        drivers: [new Types.ObjectId(driverId)],
      });

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        ConflictException,
      );
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('maps a second pending invitation to a conflict', async () => {
      driverInvitationsRepository.create.mockRejectedValue({ code: 11000 });

      await expect(service.create(ownerId, createDto)).rejects.toThrow(
        new ConflictException('A pending invitation already exists'),
      );
    });
  });

  it('lists sent and received invitations', async () => {
    driverInvitationsRepository.findAllByOwnerId.mockResolvedValue([invitation]);
    driverInvitationsRepository.findAllByDriverId.mockResolvedValue([
      invitation,
    ]);

    await expect(service.findAllByOwnerId(ownerId)).resolves.toEqual([
      invitation,
    ]);
    await expect(service.findAllByDriverId(driverId)).resolves.toEqual([
      invitation,
    ]);
  });

  describe('findOneFor', () => {
    beforeEach(() => {
      driverInvitationsRepository.findById.mockResolvedValue(invitation);
    });

    it.each([
      ['owner', ownerId],
      ['driver', driverId],
    ])('returns the invitation to its %s', async (_label, userId) => {
      await expect(service.findOneFor(id, userId)).resolves.toBe(invitation);
    });

    it('hides the invitation from anyone else', async () => {
      await expect(service.findOneFor(id, strangerId)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
    });
  });

  describe('acceptInvitation', () => {
    beforeEach(() => {
      driverInvitationsRepository.findById.mockResolvedValue(invitation);
    });

    it('adds the driver to the owner drivers list, then accepts', async () => {
      await expect(
        service.acceptInvitation(id, driverId),
      ).resolves.toBeUndefined();

      expect(carsService.findById).toHaveBeenCalledWith(carId);
      expect(ownerDriversService.addDriver).toHaveBeenCalledWith(
        ownerId,
        driverId,
      );
      expect(driverInvitationsRepository.acceptInvitation).toHaveBeenCalledWith(
        id,
      );
      // Owner drivers first: a failed status update leaves the invitation
      // SENT, so a retry re-adds the driver idempotently.
      expect(
        ownerDriversService.addDriver.mock.invocationCallOrder[0],
      ).toBeLessThan(
        driverInvitationsRepository.acceptInvitation.mock
          .invocationCallOrder[0],
      );
    });

    it.each([
      ['the owner', ownerId],
      ['a stranger', strangerId],
    ])('hides the invitation from %s', async (_label, userId) => {
      await expect(service.acceptInvitation(id, userId)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
      expect(
        driverInvitationsRepository.acceptInvitation,
      ).not.toHaveBeenCalled();
    });

    it('throws when the invitation does not exist', async () => {
      driverInvitationsRepository.findById.mockResolvedValue(null);

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
    });

    it.each([DriverInvitationStatus.ACCEPTED, DriverInvitationStatus.REJECTED])(
      'throws a conflict when the invitation is already %s',
      async (status) => {
        driverInvitationsRepository.findById.mockResolvedValue({
          ...invitation,
          status,
        });

        await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
          new ConflictException(`Driver invitation already ${status}`),
        );
        expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
      },
    );

    it('throws when the car no longer exists', async () => {
      carsService.findById.mockRejectedValue(
        new NotFoundException('Car not found'),
      );

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
    });

    it('rejects a stale invitation after the car was transferred', async () => {
      carsService.findById.mockResolvedValue({
        ...car,
        owner: new Types.ObjectId(strangerId),
      });

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        ConflictException,
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
    });

    it('does not accept when adding the owner driver fails', async () => {
      ownerDriversService.addDriver.mockRejectedValue(
        new NotFoundException('Driver not found'),
      );

      await expect(service.acceptInvitation(id, driverId)).rejects.toThrow(
        new NotFoundException('Driver not found'),
      );
      expect(
        driverInvitationsRepository.acceptInvitation,
      ).not.toHaveBeenCalled();
    });
  });

  describe('rejectInvitation', () => {
    beforeEach(() => {
      driverInvitationsRepository.findById.mockResolvedValue(invitation);
    });

    it('rejects a sent invitation without touching owner drivers', async () => {
      await expect(
        service.rejectInvitation(id, driverId),
      ).resolves.toBeUndefined();
      expect(driverInvitationsRepository.rejectInvitation).toHaveBeenCalledWith(
        id,
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
    });

    it('hides the invitation from anyone but the driver', async () => {
      await expect(service.rejectInvitation(id, ownerId)).rejects.toThrow(
        NotFoundException,
      );
      expect(
        driverInvitationsRepository.rejectInvitation,
      ).not.toHaveBeenCalled();
    });
  });

  describe('cancelInvitation', () => {
    beforeEach(() => {
      driverInvitationsRepository.findById.mockResolvedValue(invitation);
    });

    it('lets the owner withdraw a sent invitation', async () => {
      driverInvitationsRepository.delete.mockResolvedValue(invitation);

      await expect(service.cancelInvitation(id, ownerId)).resolves.toBe(
        invitation,
      );
      expect(driverInvitationsRepository.delete).toHaveBeenCalledWith(id);
    });

    it('hides the invitation from the driver', async () => {
      await expect(service.cancelInvitation(id, driverId)).rejects.toThrow(
        NotFoundException,
      );
      expect(driverInvitationsRepository.delete).not.toHaveBeenCalled();
    });

    it('keeps an answered invitation', async () => {
      driverInvitationsRepository.findById.mockResolvedValue({
        ...invitation,
        status: DriverInvitationStatus.ACCEPTED,
      });

      await expect(service.cancelInvitation(id, ownerId)).rejects.toThrow(
        ConflictException,
      );
      expect(driverInvitationsRepository.delete).not.toHaveBeenCalled();
    });
  });

  describe('admin', () => {
    it('lists all invitations', async () => {
      driverInvitationsRepository.findAll.mockResolvedValue([invitation]);

      await expect(service.findAll()).resolves.toEqual([invitation]);
    });

    it('removes any invitation', async () => {
      driverInvitationsRepository.delete.mockResolvedValue(invitation);

      await expect(service.remove(id)).resolves.toBe(invitation);
    });

    it('throws when removing a missing invitation', async () => {
      driverInvitationsRepository.delete.mockResolvedValue(null);

      await expect(service.remove(id)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
    });
  });
});
