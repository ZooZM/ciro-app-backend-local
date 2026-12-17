import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { CarsService } from './cars.service';
import { CreateCarDto } from './dto/create-car.dto';
import { CreateMyCarDto } from './dto/create-my-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { CarMapper } from './mapper/car.mapper';
import { QrCodeParams } from './dto/qr-code.params';
import type { AuthedRequest } from '../common/authed-request';
import { CursorQueryDto, mapPage } from '../common/pagination';

@UseGuards(JwtAuthGuard)
@Controller('cars')
export class CarsController {
  constructor(private readonly carsService: CarsService) {}

  // ----------------admin----------------
  // Declared first so `admin/...` paths are never read as a car id.

  @UseGuards(AdminKeyGuard)
  @Post('admin')
  async adminCreate(@Body() createCarDto: CreateCarDto) {
    const car = await this.carsService.create(createCarDto);
    return CarMapper.toResponseDto(car);
  }

  @UseGuards(AdminKeyGuard)
  @Get('admin/owner/:id')
  async adminFindAllByOwnerId(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: CursorQueryDto,
  ) {
    const page = await this.carsService.adminFindPageByOwnerId(id, query);
    return mapPage(page, (car) => CarMapper.toResponseDto(car));
  }

  // Admin lookup by tag id. Kept off `:id` so `GET /cars/:id` is reachable (B-04).
  @UseGuards(AdminKeyGuard)
  @Get('by-tag/:nfcId')
  async findCarByTag(@Param('nfcId') nfcId: string) {
    const car = await this.carsService.findActiveByNfcId(nfcId);
    return CarMapper.toCarSummaryResponseDto(car);
  }

  @UseGuards(AdminKeyGuard)
  @Put('admin/:id')
  async adminUpdate(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() adminUpdateCarDto: AdminUpdateCarDto,
  ) {
    const car = await this.carsService.adminUpdate(id, adminUpdateCarDto);
    return CarMapper.toResponseDto(car);
  }

  @UseGuards(AdminKeyGuard)
  @Delete('admin/:id')
  async adminRemove(@Param('id', ParseObjectIdPipe) id: string) {
    const car = await this.carsService.adminRemove(id);
    return CarMapper.toResponseDto(car);
  }

  // ----------------user----------------

  @Post()
  async create(
    @Req() req: AuthedRequest,
    @Body() createMyCarDto: CreateMyCarDto,
  ) {
    const car = await this.carsService.create({
      ...createMyCarDto,
      owner: req.user.userId,
    });
    return CarMapper.toResponseDto(car);
  }

  @Get('me')
  async findMine(@Req() req: AuthedRequest, @Query() query: CursorQueryDto) {
    const page = await this.carsService.findPageByOwnerId(
      req.user.userId,
      query,
    );
    return mapPage(page, (car) => CarMapper.toResponseDto(car));
  }

  @Get('me/driving')
  async findDriving(@Req() req: AuthedRequest, @Query() query: CursorQueryDto) {
    const page = await this.carsService.findPageByDriverId(
      req.user.userId,
      query,
    );
    // Drivers do not see device ids or the other drivers.
    return mapPage(page, (car) =>
      CarMapper.toViewerResponseDto(car, req.user.userId),
    );
  }

  /** B-05: every active car the caller drives, with the owner populated. */
  @Get('driving')
  async findDrivingWithOwner(@Req() req: AuthedRequest) {
    const cars = await this.carsService.findDriving(req.user.userId);
    return cars.map((car) => CarMapper.toPopulatedResponseDto(car));
  }

  /** The QR code carries the car's nfcId. Only people on the car get it. */
  @Get('qr/:qrCode')
  async findCarByQrCode(
    @Req() req: AuthedRequest,
    @Param() params: QrCodeParams,
  ) {
    const car = await this.carsService.findViewableByNfcId(
      params.qrCode,
      req.user.userId,
    );
    return CarMapper.toCarSummaryResponseDto(car);
  }

  @Get(':id')
  async findById(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const car = await this.carsService.findViewable(id, req.user.userId);
    return CarMapper.toViewerResponseDto(car, req.user.userId);
  }

  @Put(':id')
  async update(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() updateCarDto: UpdateCarDto,
  ) {
    const car = await this.carsService.updateOwned(
      id,
      req.user.userId,
      updateCarDto,
    );
    return CarMapper.toResponseDto(car);
  }

  /** B-26: unpair the car's NFC tag (main owner only). */
  @Delete(':id/tag')
  async unpairTag(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const car = await this.carsService.unpairTag(id, req.user.userId);
    return CarMapper.toResponseDto(car);
  }

  @Delete(':id/drivers/:driverId')
  async removeDriver(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('driverId', ParseObjectIdPipe) driverId: string,
  ) {
    const car = await this.carsService.removeDriver(
      id,
      req.user.userId,
      driverId,
    );
    return CarMapper.toResponseDto(car);
  }

  @Delete(':id')
  async remove(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const car = await this.carsService.removeOwned(id, req.user.userId);
    return CarMapper.toResponseDto(car);
  }
}
