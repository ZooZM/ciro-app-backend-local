import {
  CarSummaryResponseDto,
  PopulatedUserResponseDto,
} from '../../cars/interface/car-response.dto';

export interface CarOwnershipResponseDto {
  id: string;
  ownerId: string;
  carId: string;
  category: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PopulatedCarOwnershipResponseDto {
  id: string;
  owner: PopulatedUserResponseDto;
  car: CarSummaryResponseDto;
  category: string;
  createdAt: Date;
  updatedAt: Date;
}
