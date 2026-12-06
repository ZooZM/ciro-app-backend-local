import { HttpException } from '@nestjs/common';

/** Stable `error` values the Ciro Fuel app maps to its own messages (B-09). */
export const FuelErrorCode = {
  CAR_NOT_FOUND: 'FUEL_CAR_NOT_FOUND',
  NO_STATION_NEARBY: 'FUEL_NO_STATION_NEARBY',
  STATION_INACTIVE: 'FUEL_STATION_INACTIVE',
  NOT_CAR_DRIVER: 'FUEL_NOT_CAR_DRIVER',
  CAR_INCOMPLETE: 'FUEL_CAR_INCOMPLETE',
  CAR_SESSION_ACTIVE: 'FUEL_CAR_SESSION_ACTIVE',
  SESSION_EXPIRED: 'FUEL_SESSION_EXPIRED',
  STEP_OUT_OF_ORDER: 'FUEL_STEP_OUT_OF_ORDER',
  SESSION_COMPLETE: 'FUEL_SESSION_COMPLETE',
  SESSION_CHANGED: 'FUEL_SESSION_CHANGED',
  EVIDENCE_MISSING: 'FUEL_EVIDENCE_MISSING',
  IMAGE_INVALID: 'FUEL_IMAGE_INVALID',
  TANK_LEVEL_TOO_HIGH: 'FUEL_TANK_LEVEL_TOO_HIGH',
  PRICES_UNAVAILABLE: 'FUEL_PRICES_UNAVAILABLE',
  NOT_FOUND: 'FUEL_NOT_FOUND',
  PLATE_TAKEN: 'FUEL_PLATE_TAKEN',
  INVITE_EXISTS: 'FUEL_INVITE_EXISTS',
} as const;

export type FuelErrorCodeValue =
  (typeof FuelErrorCode)[keyof typeof FuelErrorCode];

type HttpExceptionCtor = new (response: object) => HttpException;

/** `fuelException(ConflictException, FuelErrorCode.CAR_BUSY, 'msg')`. */
export function fuelException(
  ctor: HttpExceptionCtor,
  code: FuelErrorCodeValue,
  message: string,
): HttpException {
  return new ctor({ error: code, message });
}
