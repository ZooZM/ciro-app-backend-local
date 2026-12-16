import { Transform, Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { MANUAL_REVIEW_TEXT_MAX_LENGTH } from '../consts/payment-verification.constants';

/** Trims a string; a blank one becomes undefined. Other types go to the validators. */
function trimToUndefined({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** `POST /payment-verification/:id/manual-review` (driver). */
export class RequestManualReviewDto {
  /** Why the readings could not be taken, for the owner. */
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MANUAL_REVIEW_TEXT_MAX_LENGTH)
  reason?: string;
}

/** `POST /payment-verification/:id/manual-review/approve` (car owner). */
export class ApproveManualReviewDto {
  /** Liters read from the pump photo; charged at the official price. */
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(500)
  liters: number;
}

/** `POST /payment-verification/:id/manual-review/reject` (car owner). */
export class RejectManualReviewDto {
  @IsOptional()
  @Transform(trimToUndefined)
  @IsString()
  @MaxLength(MANUAL_REVIEW_TEXT_MAX_LENGTH)
  note?: string;
}
