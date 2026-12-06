/**
 * NFC tag ids (also used as the QR code value) and GPS tracker ids: letters,
 * digits and `:`, `_`, `-` (hex UIDs are often written as `04:A2:...`).
 */
export const DEVICE_ID_MAX_LENGTH = 64;
export const DEVICE_ID_PATTERN = /^[A-Za-z0-9:_-]+$/;

export const CAR_TEXT_MAX_LENGTH = 100;
export const MAX_TANK_CAPACITY_LITERS = 500;
export const MAX_LIFETIME_KILOMETERS = 10_000_000;

export const CAR_NOT_FOUND = 'Car not found';
export const ONLY_MAIN_OWNER = 'Only the main owner can change this car';
export const DRIVER_NOT_ON_CAR = 'Driver is not assigned to this car';
export const CAR_ALREADY_EXISTS = 'A car with these details already exists';
export const LICENSE_PLATE_TAKEN =
  'A car with this license plate already exists';
export const NFC_ID_TAKEN = 'This NFC tag is already assigned to a car';
export const GPS_ID_TAKEN = 'This GPS tracker is already assigned to a car';
