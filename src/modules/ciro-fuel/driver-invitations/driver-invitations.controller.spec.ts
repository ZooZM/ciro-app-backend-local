import { allowAllGuards } from '../guards/testing';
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
    findOne: jest.Mock;
    acceptInvitation: jest.Mock;
    rejectInvitation: jest.Mock;
    remove: jest.Mock;
  };

  const id = '507f1f77bcf86cd799439011';
  const now = new Date('2026-01-01T00:00:00.000Z');
  const invitation = {
    _id: new Types.ObjectId(id),
    owner: new Types.ObjectId(id),
    driver: new Types.ObjectId('507f191e810c19729de860ea'),
    car: new Types.ObjectId('507f1f77bcf86cd799439012'),
    status: DriverInvitationStatus.SENT,
    createdAt: now,
    updatedAt: now,
  };
  const createDto: CreateDriverInvitationDto = {
    owner: id,
    driver: '507f191e810c19729de860ea',
    car: '507f1f77bcf86cd799439012',
  };

  beforeEach(async () => {
    driverInvitationsService = {
      create: jest.fn(),
      findAll: jest.fn(),
      findOne: jest.fn(),
      acceptInvitation: jest.fn(),
      rejectInvitation: jest.fn(),
      remove: jest.fn(),
    };

    const module: TestingModule = await allowAllGuards(
      Test.createTestingModule({
        controllers: [DriverInvitationsController],
        providers: [
          {
            provide: DriverInvitationsService,
            useValue: driverInvitationsService,
          },
        ],
      }),
    ).compile();

    controller = module.get<DriverInvitationsController>(
      DriverInvitationsController,
    );
  });

  it('creates an invitation', async () => {
    driverInvitationsService.create.mockResolvedValue(invitation);

    await expect(controller.create(createDto)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.create).toHaveBeenCalledWith(createDto);
  });

  it('lists invitations', async () => {
    driverInvitationsService.findAll.mockResolvedValue([invitation]);

    await expect(controller.findAll()).resolves.toEqual([
      DriverInvitationMapper.toResponseDto(invitation),
    ]);
    expect(driverInvitationsService.findAll).toHaveBeenCalled();
  });

  it('gets an invitation by id', async () => {
    driverInvitationsService.findOne.mockResolvedValue(invitation);

    await expect(controller.findOne(id)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.findOne).toHaveBeenCalledWith(id);
  });

  it('accepts an invitation by id', async () => {
    driverInvitationsService.acceptInvitation.mockResolvedValue(undefined);

    await expect(controller.acceptInvitation(id)).resolves.toBeUndefined();
    expect(driverInvitationsService.acceptInvitation).toHaveBeenCalledWith(id);
  });

  it('rejects an invitation by id', async () => {
    driverInvitationsService.rejectInvitation.mockResolvedValue(undefined);

    await expect(controller.rejectInvitation(id)).resolves.toBeUndefined();
    expect(driverInvitationsService.rejectInvitation).toHaveBeenCalledWith(id);
  });

  it('removes an invitation', async () => {
    driverInvitationsService.remove.mockResolvedValue(invitation);

    await expect(controller.remove(id)).resolves.toEqual(
      DriverInvitationMapper.toResponseDto(invitation),
    );
    expect(driverInvitationsService.remove).toHaveBeenCalledWith(id);
  });
});
