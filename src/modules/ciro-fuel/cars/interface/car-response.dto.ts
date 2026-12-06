import { FuelTypes } from '../../fuel-prices/enum/fuel-types-enum';
import { VehicleCategory } from '../enum/vehicle-category.enum';
import { OwnershipCategory } from '../enum/ownership-category.enum';

export interface PopulatedUserResponseDto {
  id: string;
  name?: string;
  avatarUrl?: string;
  username?: string;
}

export interface CarSummaryResponseDto {
  id: string;
  model?: string;
  brand?: string;
  licensePlate?: string;
  vehicleCategory?: VehicleCategory;
  fuelType?: FuelTypes;
  lifeTimeKilometers?: number;
  tankCapacity?: number;
  ownershipCategory?: OwnershipCategory;
  image?: string;
  isActive?: boolean;
}

export interface CarResponseDto {
  id: string;
  model: string;
  brand: string;
  licensePlate: string;
  vehicleCategory: VehicleCategory;
  fuelType: FuelTypes;
  lifeTimeKilometers: number;
  tankCapacity: number;
  ownershipCategory: OwnershipCategory;
  image: string;
  isActive: boolean;
  driverIds: string[];
  ownerId: string;
  isGpsEnabled?: boolean;
  gpsId?: string;
  nfcId?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PopulatedCarResponseDto {
  id: string;
  model: string;
  brand: string;
  licensePlate: string;
  vehicleCategory: VehicleCategory;
  fuelType: FuelTypes;
  lifeTimeKilometers: number;
  tankCapacity: number;
  ownershipCategory: OwnershipCategory;
  image: string;
  isActive: boolean;
  drivers: PopulatedUserResponseDto[];
  owner: PopulatedUserResponseDto;
  isGpsEnabled?: boolean;
  gpsId?: string;
  nfcId?: string;
  createdAt: Date;
  updatedAt: Date;
}
