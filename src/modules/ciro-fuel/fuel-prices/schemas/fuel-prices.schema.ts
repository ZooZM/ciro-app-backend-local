import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { FuelTypes } from '../enum/fuel-types-enum';

export const FUEL_PRICES_ID = 'fuel_prices';

export type FuelPricesDocument = HydratedDocument<FuelPrices>;

/** The single prices document (`_id: 'fuel_prices'`), prices in SAR per liter. */
@Schema({ timestamps: true })
export class FuelPrices implements Record<FuelTypes, number> {
  @Prop({ type: String, default: FUEL_PRICES_ID, immutable: true })
  _id: string;

  @Prop({ type: Number, required: true, min: 0 })
  gasoline_91: number;

  @Prop({ type: Number, required: true, min: 0 })
  gasoline_95: number;

  @Prop({ type: Number, required: true, min: 0 })
  gasoline_98: number;

  @Prop({ type: Number, required: true, min: 0 })
  diesel: number;

  @Prop({ type: Number, required: true, min: 0 })
  kerosene: number;

  createdAt: Date;
  updatedAt: Date;
}

export const FuelPricesSchema = SchemaFactory.createForClass(FuelPrices);
