import { CarTransferStatus } from '../enum/car-transfer-status.enum';

export interface CarTransferRequestResponseDto {
  id: string;
  carId: string;
  fromOwnerId: string;
  toOwnerId: string;
  keepDrivers: boolean;
  status: CarTransferStatus;
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}
