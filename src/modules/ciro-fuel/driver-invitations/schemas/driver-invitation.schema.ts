import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, Schema as MongooseSchema, HydratedDocument } from 'mongoose';
import { Car } from '../../cars/schemas/car.schema';
import { User } from '../../../users/schemas/user.schema';
import { DriverInvitationStatus } from '../enum/driver-invitation-status.enum';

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

  createdAt: Date;
  updatedAt: Date;
}

export const DriverInvitationSchema =
  SchemaFactory.createForClass(DriverInvitation);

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
