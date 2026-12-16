/** Most drivers one batch may invite. */
export const DRIVER_INVITATION_BATCH_MAX = 100;

export const INVITATION_NOT_FOUND = 'Driver invitation not found';
export const INVITATION_EXPIRED = 'Driver invitation has expired';
export const STALE_INVITATION = 'Car has a new owner, invitation is stale';
export const CANNOT_INVITE_SELF = 'Owner cannot invite themselves';
export const DUPLICATE_DRIVERS = 'Drivers must not contain duplicates';
export const MAX_ACCEPTED_TOO_HIGH =
  'maxAccepted cannot be more than the number of invited drivers';
export const ONLY_MAIN_OWNER_CAN_INVITE =
  'Only the main owner can invite drivers';
export const DRIVER_NOT_FOUND = 'Driver not found';
export const DRIVERS_NOT_FOUND = 'Drivers not found';
export const DRIVER_ALREADY_ON_CAR = 'Driver is already assigned to this car';
export const DRIVERS_ALREADY_ON_CAR =
  'Some drivers are already assigned to this car';
export const INVITATION_ALREADY_PENDING = 'A pending invitation already exists';
export const INVITATIONS_ALREADY_PENDING =
  'Some drivers already have a pending invitation for this car';
export const ACCEPT_CONFLICT_RETRY =
  'A concurrent change blocked the accept, try again';
