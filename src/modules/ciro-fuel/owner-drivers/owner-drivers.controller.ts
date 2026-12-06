import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { Self, SelfGuard } from '../guards/self.guard';
import { OwnerDriversRecordGuard } from '../guards/resource-guards';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { AddOwnerDriverDto } from './dto/add-owner-driver.dto';
import { CreateOwnerDriversDto } from './dto/create-owner-drivers.dto';
import { OwnerDriversMapper } from './mapper/owner-drivers.mapper';
import { OwnerDriversService } from './owner-drivers.service';

@Controller('owner-drivers')
export class OwnerDriversController {
  constructor(private readonly ownerDriversService: OwnerDriversService) {}

  @UseGuards(JwtAuthGuard, SelfGuard)
  @Self('body', 'owner')
  @Post()
  async create(@Body() createOwnerDriversDto: CreateOwnerDriversDto) {
    const ownerDrivers = await this.ownerDriversService.create(
      createOwnerDriversDto,
    );
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @UseGuards(AdminKeyGuard)
  @Get()
  async findAll() {
    const ownerDrivers = await this.ownerDriversService.findAll();
    return ownerDrivers.map((entity) =>
      OwnerDriversMapper.toResponseDto(entity),
    );
  }

  @UseGuards(JwtAuthGuard, SelfGuard)
  @Self('param', 'ownerId')
  @Get('owner/:ownerId')
  async findByOwnerId(@Param('ownerId', ParseObjectIdPipe) ownerId: string) {
    const ownerDrivers = await this.ownerDriversService.findByOwnerId(ownerId);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @UseGuards(JwtAuthGuard, OwnerDriversRecordGuard)
  @Get(':id')
  async findOne(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerDrivers = await this.ownerDriversService.findOne(id);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @UseGuards(JwtAuthGuard, SelfGuard)
  @Self('param', 'ownerId')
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

  @UseGuards(JwtAuthGuard, SelfGuard)
  @Self('param', 'ownerId')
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

  @UseGuards(JwtAuthGuard, OwnerDriversRecordGuard)
  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerDrivers = await this.ownerDriversService.remove(id);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }
}
