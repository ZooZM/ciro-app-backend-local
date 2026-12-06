import { join } from 'path';
import { PaymentVerificationStatus } from '../enum/payment-verification-status.enum';

/**
 * Evidence images live outside the public static `/uploads` root and are
 * served only through `GET /payment-verification/:id/images/:type`.
 */
export const PAYMENT_VERIFICATION_UPLOAD_DIR =
  process.env.PAYMENT_VERIFICATION_UPLOAD_DIR ??
  join(process.cwd(), 'private-uploads', 'payment-verification');

export const CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS = Number(
  process.env.CIRO_FUEL_PAYMENT_VERIFICATION_SESSION_TTL_MS ?? 30 * 60 * 1000,
);

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

export const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export const IMAGE_CONTENT_TYPES: Record<string, string> = Object.fromEntries(
  Object.entries(IMAGE_EXTENSIONS).map(([mime, ext]) => [ext, mime]),
);

/** The `:type` of the image route, and the field that stores each image. */
export const IMAGE_FIELDS = {
  'dashboard-before': 'carDashboardImageBefore',
  pump: 'pumper_image',
  'dashboard-after': 'carDashboardImageAfter',
} as const;
export type ImageKind = keyof typeof IMAGE_FIELDS;

/** The driver's steps; idle sessions at these expire after the session TTL. */
export const IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES = [
  PaymentVerificationStatus.NFC_SCANNED,
  PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING,
  PaymentVerificationStatus.PUMP_READING_CAPTURED,
  PaymentVerificationStatus.DASHBOARD_AFTER_FUELING,
];

/**
 * Non-terminal statuses: at most one of these may exist per car. A manual
 * review keeps the car's slot until the owner decides or it expires.
 */
export const ACTIVE_PAYMENT_VERIFICATION_STATUSES = [
  ...IN_PROGRESS_PAYMENT_VERIFICATION_STATUSES,
  PaymentVerificationStatus.MANUAL_REVIEW_PENDING,
];

/**
 * How long the car owner has to decide a manual verification, from the
 * driver's submission. Short: the driver waits at the station.
 */
export const CIRO_FUEL_MANUAL_REVIEW_TTL_MS = Number(
  process.env.CIRO_FUEL_MANUAL_REVIEW_TTL_MS ?? 10 * 60 * 1000,
);

/** Longest driver reason or owner note on a manual verification. */
export const MANUAL_REVIEW_TEXT_MAX_LENGTH = 500;

/** Push `data.type` values. */
export const PUSH_MANUAL_REVIEW_REQUESTED = 'ciroFuel.manualReviewRequested';
export const PUSH_MANUAL_REVIEW_DECIDED = 'ciroFuel.manualReviewDecided';

/** Sessions whose evidence is deleted once it is old enough. */
export const EVIDENCE_PURGE_STATUSES = [
  PaymentVerificationStatus.EXPIRED,
  PaymentVerificationStatus.REJECTED,
];

/**
 * Slack on the tank-space check, as a share of the tank capacity: dashboard
 * gauges are imprecise. 0.05 is 3 liters on a 60-liter tank.
 */
export const TANK_SPACE_TOLERANCE_RATIO = 0.05;

// Maintenance: expires abandoned sessions and deletes old evidence.
export const PV_MAINTENANCE_QUEUE = 'ciro-fuel-pv-maintenance';
export const PV_MAINTENANCE_JOB = 'maintenance';
export const PV_MAINTENANCE_SCHEDULER = 'ciro-fuel-pv-maintenance';
export const PV_MAINTENANCE_INTERVAL_MS = 10 * 60 * 1000;
/** Evidence of expired and rejected sessions is kept this long. */
export const EVIDENCE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
/** Most sessions whose evidence one maintenance run deletes. */
export const EVIDENCE_PURGE_BATCH = 200;

export const PAYMENT_VERIFICATION_NOT_FOUND = 'Payment verification not found';
export const CAR_OWNER_CHANGED =
  'The car changed owner during verification; start again';
export const DRIVER_NO_LONGER_ASSIGNED =
  'Driver is no longer assigned to this car';
export const AWAITING_OWNER_REVIEW =
  "Payment verification is awaiting the car owner's review";
export const MANUAL_REVIEW_EXPIRED =
  'The car owner did not decide in time; start again';
export const MANUAL_REVIEW_ALREADY_DECIDED = 'Manual review is already decided';
export const NOT_AWAITING_REVIEW =
  'Payment verification is not awaiting manual review';
export const READINGS_REQUIRED =
  'Readings are required unless manual verification was requested';
