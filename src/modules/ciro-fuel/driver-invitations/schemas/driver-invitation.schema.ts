import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, Schema as MongooseSchema, HydratedDocument } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { User } from '../../../users/schemas/user.schema';
import { DriverInvitationStatus } from '../enum/driver-invitation-status.enum';
import { DriverInvitationBatch } from './driver-invitation-batch.schema';

export type DriverInvitationDocument = HydratedDocument<DriverInvitation>;
export type DriverInvitationLean = DriverInvitation & { _id: Types.ObjectId };

@Schema({ timestamps: true })
export class DriverInvitation {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  owner: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  driver: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Car.name, required: true })
  car: Types.ObjectId | Partial<Car>;

  @Prop({
    type: String,
    enum: DriverInvitationStatus,
    required: true,
    default: DriverInvitationStatus.SENT,
  })
  status: DriverInvitationStatus;

  /** Set when the invitation was sent in a batch with a `maxAccepted` limit. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: DriverInvitationBatch.name,
    required: false,
  })
  batch?: Types.ObjectId;

  createdAt: Date;
  updatedAt: Date;
}

export const DriverInvitationSchema =
  SchemaFactory.createForClass(DriverInvitation);

/**
 * Old invitation indexes, dropped at startup: the any-status unique index,
 * and the first name of the partial index below (same keys, so it would
 * block building `one_pending_invitation`).
 */
export const LEGACY_INVITATION_INDEXES = [
  'owner_1_driver_1_car_1',
  'owner_driver_car_sent_unique',
];

// At most one unanswered invitation per (owner, driver, car). Answered ones
// are history, so the same driver can be invited again after a rejection.
DriverInvitationSchema.index(
  { owner: 1, driver: 1, car: 1 },
  {
    unique: true,
    partialFilterExpression: { status: DriverInvitationStatus.SENT },
    name: 'one_pending_invitation',
  },
);
// Paginated sent / received lists, newest first.
DriverInvitationSchema.index({ owner: 1, createdAt: -1, _id: -1 });
DriverInvitationSchema.index({ driver: 1, createdAt: -1, _id: -1 });
// Cascade cleanup of a car's open invitations.
DriverInvitationSchema.index({ car: 1, status: 1 });
// Expiring a full batch's remaining invitations.
DriverInvitationSchema.index(
  { batch: 1, status: 1 },
  { partialFilterExpression: { batch: { $exists: true } } },
);
