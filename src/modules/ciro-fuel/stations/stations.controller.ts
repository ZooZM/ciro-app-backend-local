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
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { StationsService } from './stations.service';
import { CreateStationDto } from './dto/create-station.dto';
import { UpdateStationDto } from './dto/update-station.dto';
import { StationMapper } from './mapper/station.mapper';

@UseGuards(JwtAuthGuard)
@Controller('stations')
export class StationsController {
  constructor(private readonly stationsService: StationsService) {}

  @UseGuards(AdminKeyGuard)
  @Post()
  async create(@Body() createStationDto: CreateStationDto) {
    const station = await this.stationsService.create(createStationDto);
    return StationMapper.toResponseDto(station);
  }

  @Get()
  async findAll() {
    const stations = await this.stationsService.findAll();
    return StationMapper.toResponseDtos(stations);
  }

  @Get(':id')
  async findOne(@Param('id', ParseObjectIdPipe) id: string) {
    const station = await this.stationsService.findById(id);
    return station ? StationMapper.toResponseDto(station) : null;
  }

  @UseGuards(AdminKeyGuard)
  @Put(':id')
  async update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() updateStationDto: UpdateStationDto,
  ) {
    const station = await this.stationsService.update(id, updateStationDto);
    return station ? StationMapper.toResponseDto(station) : null;
  }

  @UseGuards(AdminKeyGuard)
  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: string) {
    const station = await this.stationsService.remove(id);
    return station ? StationMapper.toResponseDto(station) : null;
  }
}
