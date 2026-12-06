import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Request,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { createReadStream, mkdirSync } from 'fs';
import { randomUUID } from 'crypto';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CreatePaymentVerificationDto } from './dto/create-payment-verification.dto';
import { CreatePumpReadingDto } from './dto/create-pump-reading.dto';
import { CreateDashboardAfterDto } from './dto/create-dashboard-after.dto';
import { CreateDashboardBeforeDto } from './dto/create-dashboard-before.dto';
import { PaymentVerificationStatus } from './enum/payment-verification-status.enum';
import {
  PaymentVerificationStageGuard,
  RequiresStatus,
} from './guards/payment-verification-stage.guard';
import { UploadCleanupInterceptor } from './interceptors/upload-cleanup.interceptor';
import {
  IMAGE_EXTENSIONS,
  PAYMENT_VERIFICATION_UPLOAD_DIR,
} from './consts/payment-verification.constants';
import { PaymentVerificationsService } from './payment-verifications.service';
import { FuelErrorCode, fuelException } from '../fuel-error-codes';

const PAYMENT_VERIFICATION_IMAGE_INTERCEPTOR = FileInterceptor('file', {
  storage: diskStorage({
    destination: (_req, _file, cb) => {
      mkdirSync(PAYMENT_VERIFICATION_UPLOAD_DIR, { recursive: true });
      cb(null, PAYMENT_VERIFICATION_UPLOAD_DIR);
    },
    // fileFilter has already rejected unsupported types by this point.
    filename: (_req, file, cb) => {
      cb(null, `${randomUUID()}${IMAGE_EXTENSIONS[file.mimetype]}`);
    },
  }),
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_EXTENSIONS[file.mimetype]) {
      cb(null, true);
    } else {
      cb(
        fuelException(
          BadRequestException,
          FuelErrorCode.IMAGE_INVALID,
          `Unsupported image type: ${file.mimetype}`,
        ),
        false,
      );
    }
  },
});

interface AuthenticatedRequest {
  user: { userId: string };
}

@UseGuards(JwtAuthGuard)
@Controller('payment-verification')
export class paymentVerificationsController {
  constructor(
    private readonly paymentVerificationsService: PaymentVerificationsService,
  ) {}

  @Post()
  async start(
    @Request() req: AuthenticatedRequest,
    @Body() dto: CreatePaymentVerificationDto,
  ) {
    return this.paymentVerificationsService
      .start(req.user.userId, dto)
      .then((v) => this.paymentVerificationsService.toStartResponse(v));
  }

  // Declared before ':id' so "active" is not read as an id (B-13).
  @Get('active')
  async getActive(@Request() req: AuthenticatedRequest) {
    const verification =
      await this.paymentVerificationsService.findActiveForDriver(
        req.user.userId,
      );
    return verification
      ? this.paymentVerificationsService.toResponse(verification)
      : null;
  }

  @Get(':id')
  async get(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    const verification =
      await this.paymentVerificationsService.getForDriverOrOwner(
        id,
        req.user.userId,
      );
    return this.paymentVerificationsService.toResponse(verification);
  }

  @Get(':id/images/:type')
  async getImage(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Param('type') type: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { path, contentType } =
      await this.paymentVerificationsService.getImage(
        id,
        req.user.userId,
        type,
      );
    res.set({
      'Content-Type': contentType,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(createReadStream(path));
  }

  // The guard runs before the interceptors, so nothing is written to disk for
  // sessions that are not the caller's, out of order, or expired.
  // UploadCleanupInterceptor is listed first so it wraps FileInterceptor and
  // removes the saved file if validation or the service fails afterwards.
  @Post(':id/dashboard-before')
  @HttpCode(HttpStatus.OK)
  @RequiresStatus(PaymentVerificationStatus.NFC_SCANNED)
  @UseGuards(PaymentVerificationStageGuard)
  @UseInterceptors(
    UploadCleanupInterceptor,
    PAYMENT_VERIFICATION_IMAGE_INTERCEPTOR,
  )
  async uploadDashboardBefore(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CreateDashboardBeforeDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.paymentVerificationsService
      .uploadDashboardBefore(id, req.user.userId, dto, file)
      .then((v) => this.paymentVerificationsService.toResponse(v));
  }

  @Post(':id/pump-reading')
  @HttpCode(HttpStatus.OK)
  @RequiresStatus(PaymentVerificationStatus.DASHBOARD_BEFORE_FUELING)
  @UseGuards(PaymentVerificationStageGuard)
  @UseInterceptors(
    UploadCleanupInterceptor,
    PAYMENT_VERIFICATION_IMAGE_INTERCEPTOR,
  )
  async uploadPumpReading(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CreatePumpReadingDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.paymentVerificationsService
      .uploadPumpReading(id, req.user.userId, dto, file)
      .then((v) => this.paymentVerificationsService.toResponse(v));
  }

  @Post(':id/dashboard-after')
  @HttpCode(HttpStatus.OK)
  @RequiresStatus(PaymentVerificationStatus.PUMP_READING_CAPTURED)
  @UseGuards(PaymentVerificationStageGuard)
  @UseInterceptors(
    UploadCleanupInterceptor,
    PAYMENT_VERIFICATION_IMAGE_INTERCEPTOR,
  )
  async uploadDashboardAfter(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: CreateDashboardAfterDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.paymentVerificationsService
      .uploadDashboardAfter(id, req.user.userId, dto, file)
      .then((v) => this.paymentVerificationsService.toResponse(v));
  }

  // B-14: the driver abandons an open session.
  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(@Request() req: AuthenticatedRequest, @Param('id') id: string) {
    return this.paymentVerificationsService
      .cancel(id, req.user.userId)
      .then((v) => this.paymentVerificationsService.toResponse(v));
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  async complete(
    @Request() req: AuthenticatedRequest,
    @Param('id') id: string,
  ) {
    return this.paymentVerificationsService
      .complete(id, req.user.userId)
      .then((v) => this.paymentVerificationsService.toResponse(v));
  }
}
