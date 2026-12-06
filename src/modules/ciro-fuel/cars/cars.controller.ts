import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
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

interface AuthedRequest {
  user: { userId: string };
}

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
  async adminFindAllByOwnerId(@Param('id', ParseObjectIdPipe) id: string) {
    const cars = await this.carsService.findAllByOwnerId(id);
    return cars.map(CarMapper.toResponseDto);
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
  async findMine(@Req() req: AuthedRequest) {
    const cars = await this.carsService.findAllByOwnerId(req.user.userId);
    return cars.map(CarMapper.toResponseDto);
  }

  @Get('me/driving')
  async findDriving(@Req() req: AuthedRequest) {
    const cars = await this.carsService.findAllByDriverId(req.user.userId);
    return cars.map(CarMapper.toResponseDto);
  }

  // qrCode is nfcId in database
  @Get('qr/:qrCode')
  async findCarByQrCode(@Param('qrCode') qrCode: string) {
    const car = await this.carsService.findActiveByNfcId(qrCode);
    return CarMapper.toCarSummaryResponseDto(car);
  }

  @Get(':id')
  async findById(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const car = await this.carsService.findViewable(id, req.user.userId);
    return CarMapper.toResponseDto(car);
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
