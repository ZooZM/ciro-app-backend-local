import { ConflictException } from '@nestjs/common';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';

/**
 * Turns a MongoDB duplicate-key error (11000) into a 409 with `message`;
 * any other error is rethrown unchanged. Use in a `catch` block:
 * `catch (error) { rethrowDuplicateKey(error, CAR_ALREADY_EXISTS); }`.
 */
export function rethrowDuplicateKey(error: unknown, message: string): never {
  if (isDuplicateKeyError(error)) {
    throw new ConflictException(message);
  }
  throw error;
}
