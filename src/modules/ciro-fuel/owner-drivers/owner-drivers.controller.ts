import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { AddOwnerDriverDto } from './dto/add-owner-driver.dto';
import { CreateOwnerDriversDto } from './dto/create-owner-drivers.dto';
import { OwnerDriversMapper } from './mapper/owner-drivers.mapper';
import { OwnerDriversService } from './owner-drivers.service';

@Controller('owner-drivers')
export class OwnerDriversController {
  constructor(private readonly ownerDriversService: OwnerDriversService) {}

  @Post()
  async create(@Body() createOwnerDriversDto: CreateOwnerDriversDto) {
    const ownerDrivers = await this.ownerDriversService.create(
      createOwnerDriversDto,
    );
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @Get()
  async findAll() {
    const ownerDrivers = await this.ownerDriversService.findAll();
    return ownerDrivers.map((entity) =>
      OwnerDriversMapper.toResponseDto(entity),
    );
  }

  @Get('owner/:ownerId')
  async findByOwnerId(@Param('ownerId', ParseObjectIdPipe) ownerId: string) {
    const ownerDrivers = await this.ownerDriversService.findByOwnerId(ownerId);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @Get(':id')
  async findOne(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerDrivers = await this.ownerDriversService.findOne(id);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @Post('owner/:ownerId/drivers')
  async addDriver(
    @Param('ownerId', ParseObjectIdPipe) ownerId: string,
    @Body() addOwnerDriverDto: AddOwnerDriverDto,
  ) {
    const ownerDrivers = await this.ownerDriversService.addDriver(
      ownerId,
      addOwnerDriverDto.driver,
    );
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @Delete('owner/:ownerId/drivers/:driverId')
  async removeDriver(
    @Param('ownerId', ParseObjectIdPipe) ownerId: string,
    @Param('driverId', ParseObjectIdPipe) driverId: string,
  ) {
    const ownerDrivers = await this.ownerDriversService.removeDriver(
      ownerId,
      driverId,
    );
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerDrivers = await this.ownerDriversService.remove(id);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }
}
