import { join } from 'path';

/** Where car model images live on disk; served at `/uploads/car-models/`. */
export const CAR_MODEL_IMAGES_DIR = join(
  process.cwd(),
  'uploads',
  'car-models',
);

export const CAR_MODEL_PLACEHOLDER_FILE = 'placeholder.png';

/**
 * What `CarModelImagesService.generateImage` returns until real generation
 * is implemented. The module writes the file at startup if it is missing.
 */
export const CAR_MODEL_PLACEHOLDER_IMAGE = `/uploads/car-models/${CAR_MODEL_PLACEHOLDER_FILE}`;

/** A brand or model as a lookup key: trimmed, whitespace collapsed, lower case. */
export function normalizeCarText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').toLowerCase();
}
