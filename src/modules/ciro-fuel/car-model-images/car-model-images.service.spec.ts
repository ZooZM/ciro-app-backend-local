import { Test, TestingModule } from '@nestjs/testing';
import { Types } from 'mongoose';
import { join } from 'path';
import { mkdir, writeFile } from 'fs/promises';
import { CarModelImagesRepository } from './car-model-images.repository';
import { CarModelImagesService } from './car-model-images.service';
import {
  CAR_MODEL_IMAGES_DIR,
  CAR_MODEL_PLACEHOLDER_IMAGE,
  normalizeCarText,
} from './car-model-images.constants';

jest.mock('fs/promises', () => ({
  ...jest.requireActual<object>('fs/promises'),
  mkdir: jest.fn(),
  writeFile: jest.fn(),
}));

describe('CarModelImagesService', () => {
  let service: CarModelImagesService;
  let repository: {
    findByBrandAndModel: jest.Mock;
    insertIfMissing: jest.Mock;
  };

  const stored = (brand: string, model: string, image: string) => ({
    _id: new Types.ObjectId(),
    brand,
    model,
    image,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  beforeEach(async () => {
    repository = {
      findByBrandAndModel: jest.fn().mockResolvedValue(null),
      insertIfMissing: jest.fn((brand: string, model: string, image: string) =>
        Promise.resolve(stored(brand, model, image)),
      ),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CarModelImagesService,
        { provide: CarModelImagesRepository, useValue: repository },
      ],
    }).compile();

    service = module.get(CarModelImagesService);
  });

  it('normalizes the lookup keys', () => {
    expect(normalizeCarText('  Land   Cruiser ')).toBe('land cruiser');
  });

  it("reuses an existing model's image without generating one", async () => {
    repository.findByBrandAndModel.mockResolvedValue(
      stored('toyota', 'corolla', '/uploads/car-models/corolla.png'),
    );
    const generate = jest.spyOn(service, 'generateImage');

    await expect(service.getImageFor(' Toyota', 'Corolla ')).resolves.toBe(
      '/uploads/car-models/corolla.png',
    );
    expect(repository.findByBrandAndModel).toHaveBeenCalledWith(
      'toyota',
      'corolla',
    );
    expect(generate).not.toHaveBeenCalled();
    expect(repository.insertIfMissing).not.toHaveBeenCalled();
  });

  it('keys on the brand too, so one model name can have two images', async () => {
    await service.getImageFor('Mazda', '3');
    await service.getImageFor('BMW', '3');

    expect(repository.findByBrandAndModel.mock.calls).toEqual([
      ['mazda', '3'],
      ['bmw', '3'],
    ]);
    expect(repository.insertIfMissing).toHaveBeenCalledTimes(2);
  });

  it('generates and stores the image of a new model', async () => {
    const generate = jest
      .spyOn(service, 'generateImage')
      .mockResolvedValue('https://cdn.example.com/models/camry.png');

    await expect(service.getImageFor('Toyota', 'Camry')).resolves.toBe(
      'https://cdn.example.com/models/camry.png',
    );
    expect(generate).toHaveBeenCalledWith('Toyota', 'Camry');
    expect(repository.insertIfMissing).toHaveBeenCalledWith(
      'toyota',
      'camry',
      'https://cdn.example.com/models/camry.png',
    );
  });

  it('uses the stored image when another request created the model first', async () => {
    repository.insertIfMissing.mockResolvedValue(
      stored('toyota', 'camry', '/uploads/car-models/first.png'),
    );

    await expect(service.getImageFor('Toyota', 'Camry')).resolves.toBe(
      '/uploads/car-models/first.png',
    );
  });

  it('reads the winner after losing a concurrent insert', async () => {
    repository.insertIfMissing.mockRejectedValue(
      Object.assign(new Error('E11000'), { code: 11000 }),
    );
    repository.findByBrandAndModel
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(
        stored('toyota', 'camry', '/uploads/car-models/first.png'),
      );

    await expect(service.getImageFor('Toyota', 'Camry')).resolves.toBe(
      '/uploads/car-models/first.png',
    );
  });

  it('rethrows other storage errors', async () => {
    repository.insertIfMissing.mockRejectedValue(new Error('db down'));

    await expect(service.getImageFor('Toyota', 'Camry')).rejects.toThrow(
      'db down',
    );
  });

  it('returns the placeholder until generation is implemented', async () => {
    await expect(service.generateImage('Toyota', 'Camry')).resolves.toBe(
      CAR_MODEL_PLACEHOLDER_IMAGE,
    );
  });

  describe('onModuleInit', () => {
    const mkdirMock = mkdir as jest.Mock;
    const writeFileMock = writeFile as jest.Mock;

    beforeEach(() => {
      mkdirMock.mockReset().mockResolvedValue(undefined);
      writeFileMock.mockReset().mockResolvedValue(undefined);
    });

    it('writes the placeholder PNG where its URL points, never overwriting', async () => {
      await service.onModuleInit();

      expect(mkdirMock).toHaveBeenCalledWith(CAR_MODEL_IMAGES_DIR, {
        recursive: true,
      });
      const [path, bytes, options] = writeFileMock.mock.calls[0] as [
        string,
        Buffer,
        { flag: string },
      ];
      expect(path).toBe(join(CAR_MODEL_IMAGES_DIR, 'placeholder.png'));
      expect(CAR_MODEL_PLACEHOLDER_IMAGE).toBe(
        '/uploads/car-models/placeholder.png',
      );
      expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
      expect(options).toEqual({ flag: 'wx' });
    });

    it('keeps an existing file', async () => {
      writeFileMock.mockRejectedValue(
        Object.assign(new Error('exists'), { code: 'EEXIST' }),
      );

      await expect(service.onModuleInit()).resolves.toBeUndefined();
    });

    it('fails startup on other file errors', async () => {
      writeFileMock.mockRejectedValue(
        Object.assign(new Error('read-only'), { code: 'EROFS' }),
      );

      await expect(service.onModuleInit()).rejects.toThrow('read-only');
    });
  });
});
