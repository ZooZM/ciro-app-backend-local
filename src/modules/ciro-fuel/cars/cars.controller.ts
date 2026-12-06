import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  UseGuards,
} from '@nestjs/common';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { CarsService } from './cars.service';
import { CreateCarDto } from './dto/create-car.dto';
import { UpdateCarDto } from './dto/update-car.dto';
import { AdminUpdateCarDto } from './dto/admin-update-car.dto';
import { CarMapper } from './mapper/car.mapper';

@Controller('cars')
export class CarsController {
  constructor(private readonly carsService: CarsService) {}

  @Post()
  async create(@Body() createCarDto: CreateCarDto) {
    const car = await this.carsService.create(createCarDto);
    return CarMapper.toResponseDto(car);
  }

  // Admin lookup by tag id. Moved off `:qrCode` so `GET /cars/:id` is
  // reachable (B-04).
  @UseGuards(AdminKeyGuard)
  @Get('by-tag/:nfcId')
  async findCarByTag(@Param('nfcId') nfcId: string) {
    const car = await this.carsService.findActiveByNfcId(nfcId);
    return CarMapper.toCarSummaryResponseDto(car);
  }

  @Get('owner/:id')
  async findAllByOwnerId(@Param('id') id: string) {
    const cars = await this.carsService.findAllByOwnerId(id);
    return cars.map(CarMapper.toResponseDto);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    const car = await this.carsService.findById(id);
    return CarMapper.toResponseDto(car);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() updateCarDto: UpdateCarDto) {
    const car = await this.carsService.update(id, updateCarDto);
    return CarMapper.toResponseDto(car);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    const car = await this.carsService.remove(id);
    return CarMapper.toResponseDto(car);
  }

  // ----------------admin----------------

  @Put('admin/:id')
  async adminUpdate(
    @Param('id') id: string,
    @Body() adminUpdateCarDto: AdminUpdateCarDto,
  ) {
    const car = await this.carsService.adminUpdate(id, adminUpdateCarDto);
    return CarMapper.toResponseDto(car);
  }
}
