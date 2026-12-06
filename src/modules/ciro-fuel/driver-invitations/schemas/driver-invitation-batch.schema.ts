import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { User } from '../../../users/schemas/user.schema';

export type DriverInvitationBatchDocument =
  HydratedDocument<DriverInvitationBatch>;
export type DriverInvitationBatchLean = DriverInvitationBatch & {
  _id: Types.ObjectId;
};

/**
 * Invitations sent together with a limit: at most `maxAccepted` of them can be
 * accepted. `acceptedCount` is taken atomically on each accept; the accept
 * that fills the batch expires its remaining SENT invitations.
 */
@Schema({ timestamps: true })
export class DriverInvitationBatch {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: User.name, required: true })
  owner: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: Car.name, required: true })
  car: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1 })
  maxAccepted: number;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  acceptedCount: number;

  createdAt: Date;
  updatedAt: Date;
}

export const DriverInvitationBatchSchema = SchemaFactory.createForClass(
  DriverInvitationBatch,
);
