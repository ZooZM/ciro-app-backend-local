import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CarModelImageDocument = HydratedDocument<CarModelImage>;
export type CarModelImageLean = CarModelImage & { _id: Types.ObjectId };

/**
 * One image per car brand and model, shared by every car of that model.
 * Created the first time a car of the model is added.
 */
@Schema({ timestamps: true })
export class CarModelImage {
  _id: Types.ObjectId;

  /**
   * `brand` and `model` are lookup keys: trimmed, inner whitespace collapsed,
   * lower case (`normalizeCarText`), so "Toyota Corolla" and " toyota
   * corolla " share an image.
   */
  @Prop({ type: String, required: true })
  brand: string;

  @Prop({ type: String, required: true })
  model: string;

  /** An http(s) URL or an `/uploads/` path, like `Car.image`. */
  @Prop({ type: String, required: true, trim: true })
  image: string;

  createdAt: Date;
  updatedAt: Date;
}

export const CarModelImageSchema = SchemaFactory.createForClass(CarModelImage);

// One image per brand and model; also serves the lookup.
CarModelImageSchema.index({ brand: 1, model: 1 }, { unique: true });
