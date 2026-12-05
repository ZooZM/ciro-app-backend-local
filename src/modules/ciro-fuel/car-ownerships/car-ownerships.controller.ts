import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import { CarOwnershipsService } from './car-ownerships.service';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import { CarOwnershipMapper } from './mapper/car-ownership.mapper';

@Controller('car-ownerships')
export class CarOwnershipsController {
  constructor(private readonly carOwnershipsService: CarOwnershipsService) {}

  @Post()
  async create(@Body() createCarOwnershipDto: CreateCarOwnershipDto) {
    const ownership = await this.carOwnershipsService.create(
      createCarOwnershipDto,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @Get('owner/:id')
  async findAllByOwnerId(@Param('id') id: string) {
    const ownerships = await this.carOwnershipsService.findAllByOwnerId(id);
    return ownerships.map(CarOwnershipMapper.toResponseDto);
  }

  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() updateCarOwnershipDto: UpdateCarOwnershipDto,
  ) {
    const ownership = await this.carOwnershipsService.update(
      id,
      updateCarOwnershipDto,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    const ownership = await this.carOwnershipsService.remove(id);
    return ownership ? CarOwnershipMapper.toResponseDto(ownership) : null;
  }
}
