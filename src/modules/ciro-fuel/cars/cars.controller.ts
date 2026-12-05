import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
} from '@nestjs/common';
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

  // qrCode is nfcId in database
  @Get(':qrCode')
  async findCarByQrCode(@Param('qrCode') qrCode: string) {
    const car = await this.carsService.findActiveByNfcId(qrCode);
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
