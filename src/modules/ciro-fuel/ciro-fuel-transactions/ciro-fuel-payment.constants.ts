import type { ConfigService } from '@nestjs/config';
import type { JobsOptions } from 'bullmq';

export const CIRO_FUEL_PAYMENT_QUEUE = 'ciro-fuel-payment';
export const CIRO_FUEL_PAYMENT_JOB = 'process-payment';
export const CIRO_FUEL_SWEEP_JOB = 'sweep';
export const CIRO_FUEL_SWEEP_SCHEDULER = 'ciro-fuel-sweep';

/** Most transactions (and most verifications) one sweep picks up. */
export const CIRO_FUEL_SWEEP_BATCH = 500;
/** An accepted verification gets this long to create its transaction. */
export const OUTBOX_GRACE_MS = 60 * 1000;
/** How far back the sweep looks for accepted verifications. */
export const OUTBOX_LOOKBACK_MS = 24 * 60 * 60 * 1000;

export const CIRO_FUEL_PAYMENT_CONFIG = Symbol('CIRO_FUEL_PAYMENT_CONFIG');

export interface CiroFuelPaymentConfig {
  sweepIntervalMs: number;
  /** A PROCESSING claim older than this may be taken over. */
  processingLeaseMs: number;
  /** BullMQ attempts per payment job. */
  jobAttempts: number;
  /** Claims after which an untransferred payment is FAILED (MAX_ATTEMPTS). */
  maxPaymentAttempts: number;
}

export const DEFAULT_PAYMENT_CONFIG: CiroFuelPaymentConfig = {
  sweepIntervalMs: 2 * 60 * 1000,
  processingLeaseMs: 5 * 60 * 1000,
  jobAttempts: 5,
  maxPaymentAttempts: 10,
};

function positiveInt(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/** Reads the env once, at provider construction. Bad values use the default. */
export function readPaymentConfig(
  config: ConfigService,
): CiroFuelPaymentConfig {
  return {
    sweepIntervalMs: positiveInt(
      config.get('CIRO_FUEL_PAYMENT_SWEEP_INTERVAL_MS'),
      DEFAULT_PAYMENT_CONFIG.sweepIntervalMs,
    ),
    processingLeaseMs: positiveInt(
      config.get('CIRO_FUEL_PAYMENT_PROCESSING_LEASE_MS'),
      DEFAULT_PAYMENT_CONFIG.processingLeaseMs,
    ),
    jobAttempts: positiveInt(
      config.get('PAYMENT_JOB_ATTEMPTS'),
      DEFAULT_PAYMENT_CONFIG.jobAttempts,
    ),
    maxPaymentAttempts: positiveInt(
      config.get('CIRO_FUEL_PAYMENT_MAX_ATTEMPTS'),
      DEFAULT_PAYMENT_CONFIG.maxPaymentAttempts,
    ),
  };
}

export function paymentJobOptions(
  transactionId: string,
  attempts: number,
): JobsOptions {
  return {
    jobId: `ciro-fuel-payment-${transactionId}`,
    attempts,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: true,
    removeOnFail: true,
  };
}
