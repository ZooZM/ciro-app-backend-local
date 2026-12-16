import { ConflictException } from '@nestjs/common';
import { isDuplicateKeyError } from '../../wallet/ledger.errors';
import {
  FuelErrorCode,
  fuelException,
  type FuelErrorCodeValue,
} from '../fuel-error-codes';

/**
 * Turns a MongoDB duplicate-key error (11000) into a 409 with `message`;
 * any other error is rethrown unchanged. Use in a `catch` block:
 * `catch (error) { rethrowDuplicateKey(error, CAR_ALREADY_EXISTS); }`.
 * Pass `code` to attach a stable fuel error code (B-09).
 */
export function rethrowDuplicateKey(
  error: unknown,
  message: string,
  code: FuelErrorCodeValue = FuelErrorCode.CONFLICT,
): never {
  if (isDuplicateKeyError(error)) {
    throw fuelException(ConflictException, code, message);
  }
  throw error;
}
