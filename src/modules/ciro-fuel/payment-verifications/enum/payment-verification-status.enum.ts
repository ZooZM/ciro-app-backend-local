export enum PaymentVerificationStatus {
  NFC_SCANNED = 'nfc-scanned',
  DASHBOARD_BEFORE_FUELING = 'dashboard-before-fueling',
  PUMP_READING_CAPTURED = 'pump-reading-captured',
  DASHBOARD_AFTER_FUELING = 'dashboard-after-fueling',
  /** Submitted for manual verification; the car owner approves or rejects. */
  MANUAL_REVIEW_PENDING = 'manual-review-pending',
  ACCEPTED = 'accepted',
  REJECTED = 'rejected',
  EXPIRED = 'expired',
  CANCELED = 'canceled',
}
