import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { DriverInvitationsController } from './driver-invitations.controller';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationMapper } from './mapper/driver-invitation.mapper';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';

describe('DriverInvitationsController', () => {
  let controller: DriverInvitationsController;
  let driverInvitationsService: {
    create: jest.Mock;
    findAll: jest.Mock;
    findAllByOwnerId: jest.Mock;
    findAllByDriverId: jest.Mock;
    findOneFor: jest.Mock;
    acceptInvitation: jest.Mock;
    rejectInvitation: jest.Mock;
    cancelInvitation: jest.Mock;
    remove: jest.Mock;
  };

  const id = '507f1f77bcf86cd799439011';
  const userId = '507f1f77bcf86cd799439021';
  const req = { user: { userId } };
  const now = new Date('2026-01-01T00:00:00.000Z');
  const invitation = {
    _id: new Types.ObjectId(id),
    owner: new Types.ObjectId(userId),
    driver: new Types.ObjectId('507f191e810c19729de860ea'),
    car: new Types.ObjectId('507f1f77bcf86cd799439012'),
    status: DriverInvitationStatus.SENT,
    createdAt: now,
    updatedAt: now,
  };
  const createDto: CreateDriverInvitationDto = {
    driver: '507f191e810c19729de860ea',
    car: '507f1f77bcf86cd799439012',
  };

  beforeEach(async () => {
    driverInvitationsService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findAllByOwnerId: jest.fn(),
      findAllByDriverId: jest.fn(),
      findOneFor: jest.fn(),
      acceptInvitation: jest.fn(),
      rejectInvitation: jest.fn(),
      cancelInvitation: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [DriverInvitationsController],
      providers: [
        {
          provide: DriverInvitationsService,
          useValue: driverInvitationsService,
        },
        // AdminKeyGuard on the admin routes is instantiated with the module.
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    controller = module.get<DriverInvitationsController>(
      DriverInvitationsController,
    );
  });

  it('creates an invitation from the caller', async () => {
    driverInvitationsService.create.mockResolvedValue(invitation);

    await expect(controller.create(req, createDto)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.create).toHaveBeenCalledWith(
      userId,
      createDto,
    );
  });

  it('lists sent invitations', async () => {
    driverInvitationsService.findAllByOwnerId.mockResolvedValue([invitation]);

    await expect(controller.findSent(req)).resolves.toEqual([
      DriverInvitationMapper.toResponseDto(invitation),
    ]);
    expect(driverInvitationsService.findAllByOwnerId).toHaveBeenCalledWith(
      userId,
    );
  });

  it('lists received invitations', async () => {
    driverInvitationsService.findAllByDriverId.mockResolvedValue([invitation]);

    await expect(controller.findReceived(req)).resolves.toEqual([
      DriverInvitationMapper.toResponseDto(invitation),
    ]);
    expect(driverInvitationsService.findAllByDriverId).toHaveBeenCalledWith(
      userId,
    );
  });

  it('gets an invitation the caller is part of', async () => {
    driverInvitationsService.findOneFor.mockResolvedValue(invitation);

    await expect(controller.findOne(req, id)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.findOneFor).toHaveBeenCalledWith(
      id,
      userId,
    );
  });

  it('accepts an invitation as the caller', async () => {
    driverInvitationsService.acceptInvitation.mockResolvedValue(undefined);

    await expect(controller.acceptInvitation(req, id)).resolves.toBeUndefined();
    expect(driverInvitationsService.acceptInvitation).toHaveBeenCalledWith(
      id,
      userId,
    );
  });

  it('rejects an invitation as the caller', async () => {
    driverInvitationsService.rejectInvitation.mockResolvedValue(undefined);

    await expect(controller.rejectInvitation(req, id)).resolves.toBeUndefined();
    expect(driverInvitationsService.rejectInvitation).toHaveBeenCalledWith(
      id,
      userId,
    );
  });

  it('cancels an invitation as the caller', async () => {
    driverInvitationsService.cancelInvitation.mockResolvedValue(invitation);

    await expect(controller.cancel(req, id)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.cancelInvitation).toHaveBeenCalledWith(
      id,
      userId,
    );
  });

  it('admin-lists invitations', async () => {
    driverInvitationsService.findAll.mockResolvedValue([invitation]);

    await expect(controller.findAll()).resolves.toEqual([
      DriverInvitationMapper.toResponseDto(invitation),
    ]);
  });

  it('admin-removes an invitation', async () => {
    driverInvitationsService.remove.mockResolvedValue(invitation);

    await expect(controller.adminRemove(id)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.remove).toHaveBeenCalledWith(id);
  });
});
