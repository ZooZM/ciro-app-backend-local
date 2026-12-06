export enum PaymentVerificationRejectionReason {
  CAR_FUEL_TYPE_MISMATCH = 'car-fuel-type-mismatch',
  STATION_FUEL_TYPE_UNSUPPORTED = 'station-fuel-type-unsupported',
  FUEL_VOLUME_EXCEEDS_TANK_CAPACITY = 'fuel-volume-exceeds-tank-capacity',
  /** More fuel than the tank had room for, given the level before fueling. */
  FUEL_VOLUME_EXCEEDS_TANK_SPACE = 'fuel-volume-exceeds-tank-space',
  UNIT_PRICE_MISMATCH = 'unit-price-mismatch',
  TOTAL_AMOUNT_MISMATCH = 'total-amount-mismatch',
  /** The car owner rejected a manual verification. */
  MANUAL_REVIEW_REJECTED = 'manual-review-rejected',
}
