import { IsString, Matches, MaxLength } from 'class-validator';
import {
  DEVICE_ID_MAX_LENGTH,
  DEVICE_ID_PATTERN,
} from '../consts/car.constants';

/** `GET /cars/qr/:qrCode`: the QR code carries the car's NFC id. */
export class QrCodeParams {
  @IsString()
  @MaxLength(DEVICE_ID_MAX_LENGTH)
  @Matches(DEVICE_ID_PATTERN, { message: 'qrCode is not a valid code' })
  qrCode: string;
}
