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

/** Old unique index (any status), dropped at startup. */
export const LEGACY_INVITATION_INDEX = 'owner_1_driver_1_car_1';

// B-08: one *open* invitation per owner, driver and car; a rejected or
// accepted one doesn't block a new invite.
DriverInvitationSchema.index(
  { owner: 1, driver: 1, car: 1 },
  {
    name: 'owner_driver_car_sent_unique',
    unique: true,
    partialFilterExpression: { status: DriverInvitationStatus.SENT },
  },
);
DriverInvitationSchema.index({ driver: 1, createdAt: -1 });
DriverInvitationSchema.index({ owner: 1, createdAt: -1 });
