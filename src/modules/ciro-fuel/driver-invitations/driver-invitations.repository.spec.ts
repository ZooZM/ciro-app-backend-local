import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Car } from '../cars/schemas/car.schema';
import { OwnerDrivers } from '../owner-drivers/schemas/owner-drivers.schema';
import { DriverInvitationsRepository } from './driver-invitations.repository';
import { DriverInvitationStatus } from './enum/driver-invitation-status.enum';
import { DriverInvitation } from './schemas/driver-invitation.schema';
import { DriverInvitationBatch } from './schemas/driver-invitation-batch.schema';

describe('DriverInvitationsRepository', () => {
  let repository: DriverInvitationsRepository;
  let driverInvitationsModel: { updateOne: jest.Mock; updateMany: jest.Mock };
  let carsModel: { updateOne: jest.Mock };
  let ownerDriversModel: { updateOne: jest.Mock };
  const session = {} as never;

  const id = '507f1f77bcf86cd799439011';
  const carId = new Types.ObjectId('507f1f77bcf86cd799439012');
  const ownerId = new Types.ObjectId('507f1f77bcf86cd799439014');
  const driverId = new Types.ObjectId('507f1f77bcf86cd799439013');
  const batchId = new Types.ObjectId('507f1f77bcf86cd799439051');

  beforeEach(async () => {
    driverInvitationsModel = {
      updateOne: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({}),
    };
    carsModel = { updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }) };
    ownerDriversModel = { updateOne: jest.fn().mockResolvedValue({}) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DriverInvitationsRepository,
        {
          provide: getModelToken(DriverInvitation.name),
          useValue: driverInvitationsModel,
        },
        { provide: getModelToken(DriverInvitationBatch.name), useValue: {} },
        { provide: getModelToken(Car.name), useValue: carsModel },
        {
          provide: getModelToken(OwnerDrivers.name),
          useValue: ownerDriversModel,
        },
        { provide: getConnectionToken(), useValue: {} },
      ],
    }).compile();

    repository = module.get(DriverInvitationsRepository);
  });

  it('expires an invitation only while it is still sent', async () => {
    await repository.markExpired(id);

    expect(driverInvitationsModel.updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(id), status: DriverInvitationStatus.SENT },
      { $set: { status: DriverInvitationStatus.EXPIRED } },
    );
  });

  it("expires a full batch's sent invitations", async () => {
    await repository.expirePendingInBatch(batchId, session);

    expect(driverInvitationsModel.updateMany).toHaveBeenCalledWith(
      { batch: batchId, status: DriverInvitationStatus.SENT },
      { $set: { status: DriverInvitationStatus.EXPIRED } },
      { session },
    );
  });

  describe('addDriverToCar', () => {
    it('adds the driver only while the inviting owner owns the car', async () => {
      await expect(
        repository.addDriverToCar(carId, ownerId, driverId, session),
      ).resolves.toBe(true);
      expect(carsModel.updateOne).toHaveBeenCalledWith(
        { _id: carId, owner: ownerId },
        { $addToSet: { drivers: driverId } },
        { session },
      );
    });

    it('reports a car that changed owner', async () => {
      carsModel.updateOne.mockResolvedValue({ matchedCount: 0 });

      await expect(
        repository.addDriverToCar(carId, ownerId, driverId, session),
      ).resolves.toBe(false);
    });
  });

  it("upserts the owner's driver list", async () => {
    await repository.addOwnerDriver(ownerId, driverId, session);

    expect(ownerDriversModel.updateOne).toHaveBeenCalledWith(
      { owner: ownerId },
      { $addToSet: { drivers: driverId } },
      { upsert: true, session },
    );
  });
});
