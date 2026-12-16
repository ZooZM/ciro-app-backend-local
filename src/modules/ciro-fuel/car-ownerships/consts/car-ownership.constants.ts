export const OWNERSHIP_NOT_FOUND = 'Ownership not found';
export const OWNER_NOT_FOUND = 'Owner not found';
export const OWNERSHIP_ALREADY_EXISTS =
  'This user already has an ownership of this car';
export const MAIN_OWNERSHIP_PROTECTED =
  'The main ownership cannot be deleted, only transferred';
export const LAST_OWNERSHIP_PROTECTED =
  "Cannot delete the car's only ownership";

/** How long the new owner has to answer a transfer request. */
export const TRANSFER_REQUEST_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const TRANSFER_NOT_FOUND = 'Transfer request not found';
export const TRANSFER_NOT_PENDING = 'Transfer request is no longer pending';
export const TRANSFER_EXPIRED = 'Transfer request has expired';
export const TRANSFER_ALREADY_PENDING =
  'This car already has a pending transfer request';
export const ONLY_MAIN_OWNER_CAN_TRANSFER =
  'Only the main owner can transfer this car';
export const NEW_OWNER_NOT_FOUND = 'New owner not found';
export const ALREADY_MAIN_OWNER = 'User is already the main owner';
export const CAR_OWNER_CHANGED =
  'The car has a new owner, this transfer is stale';
