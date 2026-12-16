import { Injectable, OnModuleInit } from '@nestjs/common';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { CarModelImagesRepository } from './car-model-images.repository';
import {
  CAR_MODEL_IMAGES_DIR,
  CAR_MODEL_PLACEHOLDER_FILE,
  CAR_MODEL_PLACEHOLDER_IMAGE,
  normalizeCarText,
} from './car-model-images.constants';
import { renderPlaceholderPng } from './placeholder-image';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';

/** The shared image of each car brand and model. No routes: used by CarsService. */
@Injectable()
export class CarModelImagesService implements OnModuleInit {
  constructor(
    private readonly carModelImagesRepository: CarModelImagesRepository,
  ) {}

  /**
   * Writes the placeholder image once, so `CAR_MODEL_PLACEHOLDER_IMAGE`
   * resolves. An existing file (for example a custom picture) is kept.
   */
  async onModuleInit(): Promise<void> {
    await mkdir(CAR_MODEL_IMAGES_DIR, { recursive: true });
    try {
      await writeFile(
        join(CAR_MODEL_IMAGES_DIR, CAR_MODEL_PLACEHOLDER_FILE),
        renderPlaceholderPng(),
        { flag: 'wx' },
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }

  /**
   * The model's image. The first car of a brand and model generates it and
   * stores it for every later car of the same brand and model.
   *
   * Call outside a transaction: generation may be slow and has side effects,
   * and a retried transaction would repeat it.
   */
  async getImageFor(brand: string, model: string): Promise<string> {
    const brandKey = normalizeCarText(brand);
    const modelKey = normalizeCarText(model);

    const existing = await this.carModelImagesRepository.findByBrandAndModel(
      brandKey,
      modelKey,
    );
    if (existing) return existing.image;

    const generated = await this.generateImage(brand.trim(), model.trim());
    try {
      const stored = await this.carModelImagesRepository.insertIfMissing(
        brandKey,
        modelKey,
        generated,
      );
      // TODO: if another request stored the model first, `generated` is
      // unused; delete it once generateImage stores real files.
      return stored.image;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // Lost a concurrent upsert: the other request's document now exists.
      const winner = await this.carModelImagesRepository.findByBrandAndModel(
        brandKey,
        modelKey,
      );
      if (!winner) throw error;
      return winner.image;
    }
  }

  /**
   * TODO: generate a picture of the car (for example with an
   * image-generation API), store it (upload storage or a CDN) and return its
   * URL or `/uploads/` path. Until then every new model gets the placeholder,
   * and those documents keep it: regenerate them once this is implemented.
   */
  // eslint-disable-next-line @typescript-eslint/require-await, @typescript-eslint/no-unused-vars
  async generateImage(brand: string, model: string): Promise<string> {
    return CAR_MODEL_PLACEHOLDER_IMAGE;
  }
}
