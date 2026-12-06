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
    findById: jest.Mock;
    delete: jest.Mock;
    exists: jest.Mock;
    acceptInvitation: jest.Mock;
    rejectInvitation: jest.Mock;
    findOpen: jest.Mock;
    findReceived: jest.Mock;
    findSent: jest.Mock;
  };
  let usersService: { exists: jest.Mock };
  let carsService: { exists: jest.Mock; findById: jest.Mock };
  let ownerDriversService: { addDriver: jest.Mock };

  const id = '507f1f77bcf86cd799439011';
  const createDto: CreateDriverInvitationDto = {
    owner: id,
    driver: '507f191e810c19729de860ea',
    car: '507f1f77bcf86cd799439012',
  };
  const now = new Date('2026-01-01T00:00:00.000Z');
  const invitation: DriverInvitation = {
    _id: new Types.ObjectId('507f1f77bcf86cd799439099'),
    owner: new Types.ObjectId(createDto.owner),
    driver: new Types.ObjectId(createDto.driver),
    car: new Types.ObjectId(createDto.car),
    status: DriverInvitationStatus.SENT,
    createdAt: now,
    updatedAt: now,
  };

  beforeEach(async () => {
    driverInvitationsRepository = {
      create: jest.fn(),
      findAll: jest.fn(),
      findById: jest.fn(),
      delete: jest.fn(),
      exists: jest.fn().mockResolvedValue({ _id: new Types.ObjectId(id) }),
      acceptInvitation: jest.fn(),
      rejectInvitation: jest.fn(),
      findOpen: jest.fn().mockResolvedValue(null),
      findReceived: jest.fn(),
      findSent: jest.fn(),
    };
    usersService = { exists: jest.fn().mockResolvedValue(true) };
    carsService = {
      exists: jest.fn().mockResolvedValue(true),
      findById: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(createDto.car),
        owner: new Types.ObjectId(createDto.owner),
        drivers: [],
      }),
    };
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
    it('creates an invitation when owner, driver, and car exist', async () => {
      driverInvitationsRepository.create.mockResolvedValue(invitation);

      await expect(service.create(createDto)).resolves.toBe(invitation);
      expect(usersService.exists).toHaveBeenNthCalledWith(1, createDto.owner);
      expect(usersService.exists).toHaveBeenNthCalledWith(2, createDto.driver);
      expect(carsService.findById).toHaveBeenCalledWith(createDto.car);
      expect(driverInvitationsRepository.create).toHaveBeenCalledWith(
        createDto,
      );
    });

    it('rejects creation when the owner does not exist', async () => {
      usersService.exists.mockResolvedValueOnce(false);

      await expect(service.create(createDto)).rejects.toThrow(
        new NotFoundException('Owner not found'),
      );
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects creation when the driver does not exist', async () => {
      usersService.exists
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false);

      await expect(service.create(createDto)).rejects.toThrow(
        new NotFoundException('Driver not found'),
      );
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('rejects creation when the car does not exist', async () => {
      carsService.findById.mockRejectedValue(
        new NotFoundException('Car not found'),
      );

      await expect(service.create(createDto)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('B-08: only the car owner can invite', async () => {
      carsService.findById.mockResolvedValue({
        owner: new Types.ObjectId('507f1f77bcf86cd799439055'),
        drivers: [],
      });
      await expect(service.create(createDto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('B-08: the owner cannot invite themselves', async () => {
      await expect(
        service.create({ ...createDto, driver: createDto.owner }),
      ).rejects.toThrow(BadRequestException);
    });

    it('B-08: someone who already drives the car is refused', async () => {
      carsService.findById.mockResolvedValue({
        owner: new Types.ObjectId(createDto.owner),
        drivers: [new Types.ObjectId(createDto.driver)],
      });
      const err = await service.create(createDto).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect(driverInvitationsRepository.create).not.toHaveBeenCalled();
    });

    it('B-08: a second sent invitation is 409 FUEL_INVITE_EXISTS', async () => {
      driverInvitationsRepository.findOpen.mockResolvedValue({ _id: id });
      const err = await service.create(createDto).catch((e) => e);
      expect(err).toBeInstanceOf(ConflictException);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_INVITE_EXISTS',
      });
    });

    it('B-08: the unique index turns a lost race into the same 409', async () => {
      driverInvitationsRepository.create.mockRejectedValue({ code: 11000 });
      const err = await service.create(createDto).catch((e) => e);
      expect((err as ConflictException).getResponse()).toMatchObject({
        error: 'FUEL_INVITE_EXISTS',
      });
    });

    it('B-08: a re-invite after a rejection is allowed', async () => {
      // findOpen only matches status "sent", so a rejected one doesn't block.
      driverInvitationsRepository.findOpen.mockResolvedValue(null);
      driverInvitationsRepository.create.mockResolvedValue(invitation);
      await expect(service.create(createDto)).resolves.toBe(invitation);
    });
  });

  describe('B-06 lists', () => {
    it('received is filtered by the JWT user', async () => {
      driverInvitationsRepository.findReceived.mockResolvedValue([invitation]);
      await expect(service.findReceived('u1')).resolves.toEqual([invitation]);
      expect(driverInvitationsRepository.findReceived).toHaveBeenCalledWith(
        'u1',
      );
    });

    it('sent is filtered by the JWT user', async () => {
      driverInvitationsRepository.findSent.mockResolvedValue([invitation]);
      await expect(service.findSent('u1')).resolves.toEqual([invitation]);
      expect(driverInvitationsRepository.findSent).toHaveBeenCalledWith('u1');
    });
  });

  it('lists invitations', async () => {
    driverInvitationsRepository.findAll.mockResolvedValue([invitation]);

    await expect(service.findAll()).resolves.toEqual([invitation]);
    expect(driverInvitationsRepository.findAll).toHaveBeenCalled();
  });

  describe('findOne', () => {
    it('returns an invitation when found', async () => {
      driverInvitationsRepository.findById.mockResolvedValue(invitation);

      await expect(service.findOne(id)).resolves.toBe(invitation);
      expect(driverInvitationsRepository.findById).toHaveBeenCalledWith(id);
    });

    it('throws when the invitation does not exist', async () => {
      driverInvitationsRepository.findById.mockResolvedValue(null);

      await expect(service.findOne(id)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
    });
  });

  describe('remove', () => {
    it('returns the removed invitation', async () => {
      driverInvitationsRepository.delete.mockResolvedValue(invitation);

      await expect(service.remove(id)).resolves.toBe(invitation);
      expect(driverInvitationsRepository.delete).toHaveBeenCalledWith(id);
    });

    it('throws when the invitation does not exist', async () => {
      driverInvitationsRepository.delete.mockResolvedValue(null);

      await expect(service.remove(id)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
    });
  });

  describe('acceptInvitation', () => {
    beforeEach(() => {
      driverInvitationsRepository.findById.mockResolvedValue(invitation);
    });

    it('adds the driver to the owner drivers list, then accepts', async () => {
      await expect(service.acceptInvitation(id)).resolves.toBeUndefined();

      expect(driverInvitationsRepository.findById).toHaveBeenCalledWith(id);
      expect(carsService.exists).toHaveBeenCalledWith(createDto.car);
      expect(ownerDriversService.addDriver).toHaveBeenCalledWith(
        createDto.owner,
        createDto.driver,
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

    it('throws when the invitation does not exist', async () => {
      driverInvitationsRepository.findById.mockResolvedValue(null);

      await expect(service.acceptInvitation(id)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
      expect(
        driverInvitationsRepository.acceptInvitation,
      ).not.toHaveBeenCalled();
    });

    it.each([DriverInvitationStatus.ACCEPTED, DriverInvitationStatus.REJECTED])(
      'throws a conflict when the invitation is already %s',
      async (status) => {
        driverInvitationsRepository.findById.mockResolvedValue({
          ...invitation,
          status,
        });

        await expect(service.acceptInvitation(id)).rejects.toThrow(
          new ConflictException(`Driver invitation already ${status}`),
        );
        expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
        expect(
          driverInvitationsRepository.acceptInvitation,
        ).not.toHaveBeenCalled();
      },
    );

    it('throws when the car no longer exists', async () => {
      carsService.exists.mockResolvedValue(false);

      await expect(service.acceptInvitation(id)).rejects.toThrow(
        new NotFoundException('Car not found'),
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
      expect(
        driverInvitationsRepository.acceptInvitation,
      ).not.toHaveBeenCalled();
    });

    it('does not accept when adding the owner driver fails', async () => {
      ownerDriversService.addDriver.mockRejectedValue(
        new NotFoundException('Driver not found'),
      );

      await expect(service.acceptInvitation(id)).rejects.toThrow(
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
      await expect(service.rejectInvitation(id)).resolves.toBeUndefined();
      expect(driverInvitationsRepository.findById).toHaveBeenCalledWith(id);
      expect(driverInvitationsRepository.rejectInvitation).toHaveBeenCalledWith(
        id,
      );
      expect(ownerDriversService.addDriver).not.toHaveBeenCalled();
    });

    it('throws when the invitation does not exist', async () => {
      driverInvitationsRepository.findById.mockResolvedValue(null);

      await expect(service.rejectInvitation(id)).rejects.toThrow(
        new NotFoundException('Driver invitation not found'),
      );
      expect(
        driverInvitationsRepository.rejectInvitation,
      ).not.toHaveBeenCalled();
    });

    it.each([DriverInvitationStatus.ACCEPTED, DriverInvitationStatus.REJECTED])(
      'throws a conflict when the invitation is already %s',
      async (status) => {
        driverInvitationsRepository.findById.mockResolvedValue({
          ...invitation,
          status,
        });

        await expect(service.rejectInvitation(id)).rejects.toThrow(
          new ConflictException(`Driver invitation already ${status}`),
        );
        expect(
          driverInvitationsRepository.rejectInvitation,
        ).not.toHaveBeenCalled();
      },
    );
  });
});
