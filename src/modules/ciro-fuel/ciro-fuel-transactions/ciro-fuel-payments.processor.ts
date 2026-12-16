import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Inject, Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { CiroFuelPaymentsService } from './ciro-fuel-payments.service';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import {
  CIRO_FUEL_PAYMENT_CONFIG,
  CIRO_FUEL_PAYMENT_JOB,
  CIRO_FUEL_PAYMENT_QUEUE,
  CIRO_FUEL_SWEEP_JOB,
  CIRO_FUEL_SWEEP_SCHEDULER,
} from './ciro-fuel-payment.constants';
import type { CiroFuelPaymentConfig } from './ciro-fuel-payment.constants';

type PaymentJob = Job<{ transactionId: string }>;

@Processor(CIRO_FUEL_PAYMENT_QUEUE)
export class CiroFuelPaymentsProcessor
  extends WorkerHost
  implements OnModuleInit
{
  private readonly logger = new Logger(CiroFuelPaymentsProcessor.name);

  constructor(
    private readonly paymentsService: CiroFuelPaymentsService,
    private readonly transactionsService: CiroFuelTransactionsService,
    @InjectQueue(CIRO_FUEL_PAYMENT_QUEUE) private readonly queue: Queue,
    @Inject(CIRO_FUEL_PAYMENT_CONFIG)
    private readonly config: CiroFuelPaymentConfig,
  ) {
    super();
  }

  /**
   * Registers the recovery sweep as a job scheduler: Redis keeps one schedule
   * for the whole cluster, so one instance runs each sweep.
   */
  async onModuleInit(): Promise<void> {
    try {
      await this.queue.upsertJobScheduler(
        CIRO_FUEL_SWEEP_SCHEDULER,
        { every: this.config.sweepIntervalMs },
        { name: CIRO_FUEL_SWEEP_JOB, data: {} },
      );
    } catch (error) {
      this.logger.error(
        `Could not register the payment sweep: ${(error as Error).message}`,
      );
    }
  }

  /** BullMQ entry point; payment rules and state changes live in the services. */
  async process(job: Job): Promise<void> {
    switch (job.name) {
      case CIRO_FUEL_PAYMENT_JOB:
        await this.paymentsService.processPendingTransaction(
          (job as PaymentJob).data.transactionId,
        );
        return;
      case CIRO_FUEL_SWEEP_JOB:
        await this.transactionsService.sweep();
        return;
      default:
        this.logger.warn(`Ignoring unknown job ${job.name}`);
    }
  }

  /** The transaction stays claimable; the next sweep queues it again. */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    if (!job) return;
    const target =
      job.name === CIRO_FUEL_PAYMENT_JOB
        ? `transaction ${(job as PaymentJob).data.transactionId}`
        : job.name;
    this.logger.warn(
      `Job ${job.name} for ${target} failed (attempt ${job.attemptsMade}/${job.opts.attempts ?? 1}): ${error.message}`,
    );
  }
}
