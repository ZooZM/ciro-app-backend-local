import { Types } from 'mongoose';
import { CarTransferStatus } from '../enum/car-transfer-status.enum';
import { CarTransferRequestLean } from '../schemas/car-transfer-request.schema';
import { CarTransferRequestMapper } from './car-transfer-request.mapper';

describe('CarTransferRequestMapper', () => {
  const now = new Date('2026-01-01T00:00:00.000Z');
  const request = (
    status: CarTransferStatus,
    expiresAt: Date,
  ): CarTransferRequestLean => ({
    _id: new Types.ObjectId('507f1f77bcf86cd799439031'),
    car: new Types.ObjectId('507f191e810c19729de860ea'),
    fromOwner: new Types.ObjectId('507f1f77bcf86cd799439011'),
    toOwner: new Types.ObjectId('507f1f77bcf86cd799439099'),
    keepDrivers: true,
    status,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });
  const later = new Date('2026-01-08T00:00:00.000Z');

  it('maps ids and fields', () => {
    expect(
      CarTransferRequestMapper.toResponseDto(
        request(CarTransferStatus.PENDING, later),
        now,
      ),
    ).toEqual({
      id: '507f1f77bcf86cd799439031',
      carId: '507f191e810c19729de860ea',
      fromOwnerId: '507f1f77bcf86cd799439011',
      toOwnerId: '507f1f77bcf86cd799439099',
      keepDrivers: true,
      status: CarTransferStatus.PENDING,
      expiresAt: later,
      createdAt: now,
      updatedAt: now,
    });
  });

  it('shows an overdue pending request as expired', () => {
    expect(
      CarTransferRequestMapper.toResponseDto(
        request(CarTransferStatus.PENDING, now),
        now,
      ).status,
    ).toBe(CarTransferStatus.EXPIRED);
  });

  it('keeps an answered status after the expiry date', () => {
    expect(
      CarTransferRequestMapper.toResponseDto(
        request(CarTransferStatus.ACCEPTED, now),
        later,
      ).status,
    ).toBe(CarTransferStatus.ACCEPTED);
  });
});
