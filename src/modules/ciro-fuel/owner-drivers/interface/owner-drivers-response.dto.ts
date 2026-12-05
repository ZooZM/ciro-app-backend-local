import { PopulatedUserResponseDto } from '../../cars/interface/car-response.dto';

export interface OwnerDriversResponseDto {
  id: string;
  ownerId: string;
  driverIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface PopulatedOwnerDriversResponseDto {
  id: string;
  owner: PopulatedUserResponseDto;
  drivers: PopulatedUserResponseDto[];
  createdAt: Date;
  updatedAt: Date;
}
