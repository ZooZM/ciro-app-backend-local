import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import type { UUID } from 'crypto';
import { CiroFuelPaymentStatus } from '../enums/ciro-fuel-payment-status.enum';

export type CiroFuelPaymentDocument = HydratedDocument<CiroFuelPayment>;

@Schema({ timestamps: true })
export class CiroFuelPayment {
  @Prop({ type: String, required: true })
  _id: UUID;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  owner: Types.ObjectId;

  @Prop({ type: String, required: true, unique: true })
  orderId: string;

  @Prop({ type: String, required: true })
  idempotencyKey: string;

  @Prop({ type: Number, required: true, min: 1 })
  amountHalalas: number;

  @Prop({
    type: String,
    enum: CiroFuelPaymentStatus,
    required: true,
    default: CiroFuelPaymentStatus.INITIATING,
  })
  status: CiroFuelPaymentStatus;

  @Prop({ type: String })
  redirectUrl?: string;

  @Prop({ type: String })
  providerTransactionId?: string;

  @Prop({ type: String })
  providerStatus?: string;

  @Prop({ type: String })
  failureReason?: string;

  @Prop({ type: Date })
  creditedAt?: Date;
}

export const CiroFuelPaymentSchema =
  SchemaFactory.createForClass(CiroFuelPayment);

CiroFuelPaymentSchema.index({ owner: 1, idempotencyKey: 1 }, { unique: true });
