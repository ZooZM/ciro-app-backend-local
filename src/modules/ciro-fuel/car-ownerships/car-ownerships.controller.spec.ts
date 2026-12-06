import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CarOwnershipsController } from './car-ownerships.controller';
import { CarOwnershipsService } from './car-ownerships.service';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import { CarOwnership } from './schema/car-ownership.schema';
import { CarOwnershipMapper } from './mapper/car-ownership.mapper';

describe('CarOwnershipsController', () => {
  let controller: CarOwnershipsController;
  let carOwnershipsService: {
    create: jest.Mock;
    findAllByOwnerId: jest.Mock;
    updateOwned: jest.Mock;
    remove: jest.Mock;
    removeOwned: jest.Mock;
  };

  const ownerId = '507f1f77bcf86cd799439011';
  const ownershipId = new Types.ObjectId('507f1f77bcf86cd799439013');
  const now = new Date('2026-01-01T00:00:00.000Z');
  const ownership: CarOwnership = {
    _id: ownershipId,
    owner: new Types.ObjectId(ownerId),
    car: new Types.ObjectId('507f191e810c19729de860ea'),
    category: 'personal',
    createdAt: now,
    updatedAt: now,
  };
  const createDto: CreateCarOwnershipDto = {
    owner: ownerId,
    car: '507f191e810c19729de860ea',
    category: 'personal',
  };

  beforeEach(async () => {
    carOwnershipsService = {
      create: jest.fn(),
      findAllByOwnerId: jest.fn(),
      updateOwned: jest.fn(),
      remove: jest.fn(),
      removeOwned: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [CarOwnershipsController],
      providers: [
        { provide: CarOwnershipsService, useValue: carOwnershipsService },
        // AdminKeyGuard on the admin routes is instantiated with the module.
        { provide: ConfigService, useValue: { get: jest.fn() } },
      ],
    }).compile();

    controller = module.get<CarOwnershipsController>(CarOwnershipsController);
  });

  it('creates an ownership', async () => {
    carOwnershipsService.create.mockResolvedValue(ownership);

    await expect(controller.create(createDto)).resolves.toEqual(
      CarOwnershipMapper.toResponseDto(ownership),
    );
    expect(carOwnershipsService.create).toHaveBeenCalledWith(createDto);
  });

  it('lists ownerships by owner', async () => {
    carOwnershipsService.findAllByOwnerId.mockResolvedValue([ownership]);

    await expect(controller.findAllByOwnerId(ownerId)).resolves.toEqual([
      CarOwnershipMapper.toResponseDto(ownership),
    ]);
    expect(carOwnershipsService.findAllByOwnerId).toHaveBeenCalledWith(ownerId);
  });

  it("lists the signed-in user's ownerships", async () => {
    carOwnershipsService.findAllByOwnerId.mockResolvedValue([ownership]);

    await expect(
      controller.findMine({ user: { userId: ownerId } }),
    ).resolves.toEqual([CarOwnershipMapper.toResponseDto(ownership)]);
    expect(carOwnershipsService.findAllByOwnerId).toHaveBeenCalledWith(ownerId);
  });

  it("updates the signed-in user's ownership", async () => {
    const id = 'ownership-id';
    const updateDto: UpdateCarOwnershipDto = { category: 'commercial' };
    carOwnershipsService.updateOwned.mockResolvedValue(ownership);

    await expect(
      controller.update({ user: { userId: ownerId } }, id, updateDto),
    ).resolves.toEqual(CarOwnershipMapper.toResponseDto(ownership));
    expect(carOwnershipsService.updateOwned).toHaveBeenCalledWith(
      id,
      ownerId,
      updateDto,
    );
  });

  it("removes the signed-in user's ownership", async () => {
    carOwnershipsService.removeOwned.mockResolvedValue(ownership);

    await expect(
      controller.removeMine({ user: { userId: ownerId } }, 'ownership-id'),
    ).resolves.toEqual(CarOwnershipMapper.toResponseDto(ownership));
    expect(carOwnershipsService.removeOwned).toHaveBeenCalledWith(
      'ownership-id',
      ownerId,
    );
  });

  it('removes an ownership', async () => {
    const id = 'ownership-id';
    carOwnershipsService.remove.mockResolvedValue(ownership);

    await expect(controller.remove(id)).resolves.toEqual(
      CarOwnershipMapper.toResponseDto(ownership),
    );
    expect(carOwnershipsService.remove).toHaveBeenCalledWith(id);
  });
});
