import {
  InjectQueue,
  OnWorkerEvent,
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import type { Job, Queue } from 'bullmq';
import { PaymentVerificationsService } from './payment-verifications.service';
import {
  PV_MAINTENANCE_INTERVAL_MS,
  PV_MAINTENANCE_JOB,
  PV_MAINTENANCE_QUEUE,
  PV_MAINTENANCE_SCHEDULER,
} from './consts/payment-verification.constants';

@Processor(PV_MAINTENANCE_QUEUE)
export class PaymentVerificationsMaintenanceProcessor
  extends WorkerHost
  implements OnModuleInit
{
  private readonly logger = new Logger(
    PaymentVerificationsMaintenanceProcessor.name,
  );

  constructor(
    private readonly paymentVerificationsService: PaymentVerificationsService,
    @InjectQueue(PV_MAINTENANCE_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  /** One schedule in Redis for the whole cluster, so one instance runs each. */
  async onModuleInit(): Promise<void> {
    try {
      await this.queue.upsertJobScheduler(
        PV_MAINTENANCE_SCHEDULER,
        { every: PV_MAINTENANCE_INTERVAL_MS },
        { name: PV_MAINTENANCE_JOB, data: {} },
      );
    } catch (error) {
      this.logger.error(
        `Could not register payment verification maintenance: ${(error as Error).message}`,
      );
    }
  }

  async process(job: Job): Promise<void> {
    if (job.name !== PV_MAINTENANCE_JOB) {
      this.logger.warn(`Ignoring unknown job ${job.name}`);
      return;
    }
    await this.paymentVerificationsService.runMaintenance();
  }

  /** The next scheduled run tries again. */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    this.logger.warn(`Job ${job?.name ?? 'unknown'} failed: ${error.message}`);
  }
}
