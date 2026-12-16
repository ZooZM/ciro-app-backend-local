import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Delete,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { StationsService } from './stations.service';
import { CreateStationDto } from './dto/create-station.dto';
import { UpdateStationDto } from './dto/update-station.dto';
import { StationMapper } from './mapper/station.mapper';
import { CursorQueryDto, mapPage } from '../common/pagination';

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

  /** Active stations, newest first. */
  @Get()
  async findAll(@Query() query: CursorQueryDto) {
    const page = await this.stationsService.findPage(query);
    return mapPage(page, (station) => StationMapper.toResponseDto(station));
  }

  /** Every station, inactive ones included. Declared before `:id`. */
  @UseGuards(AdminKeyGuard)
  @Get('admin')
  async adminFindAll(@Query() query: CursorQueryDto) {
    const page = await this.stationsService.findPage(query, true);
    return mapPage(page, (station) => StationMapper.toResponseDto(station));
  }

  @UseGuards(JwtAuthGuard)
  @Get(':id')
  async findOne(@Param('id', ParseObjectIdPipe) id: string) {
    const station = await this.stationsService.findById(id);
    return StationMapper.toResponseDto(station);
  }

  @UseGuards(AdminKeyGuard)
  @Put(':id')
  async update(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() updateStationDto: UpdateStationDto,
  ) {
    const station = await this.stationsService.update(id, updateStationDto);
    return StationMapper.toResponseDto(station);
  }

  /** Deactivates the station; it is never deleted (see StationsService). */
  @UseGuards(AdminKeyGuard)
  @Delete(':id')
  async remove(@Param('id', ParseObjectIdPipe) id: string) {
    const station = await this.stationsService.remove(id);
    return StationMapper.toResponseDto(station);
  }
}
