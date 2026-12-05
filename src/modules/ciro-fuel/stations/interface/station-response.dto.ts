import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { Location } from '../schemas/station.schema';

export interface StationResponseDto {
  id: string;
  name: string;
  location: Location;
  fuelTypes: FuelTypes[];
  address: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
