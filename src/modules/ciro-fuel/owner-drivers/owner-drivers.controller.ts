import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { AddOwnerDriverDto } from './dto/add-owner-driver.dto';
import { CreateOwnerDriversDto } from './dto/create-owner-drivers.dto';
import { OwnerDriversMapper } from './mapper/owner-drivers.mapper';
import { OwnerDriversService } from './owner-drivers.service';
import type { AuthedRequest } from '../common/authed-request';
import { CursorQueryDto, mapPage } from '../common/pagination';

/** Users gain drivers only by invitation; direct writes are admin-only. */
@UseGuards(JwtAuthGuard)
@Controller('owner-drivers')
export class OwnerDriversController {
  constructor(private readonly ownerDriversService: OwnerDriversService) {}

  // ----------------user----------------

  @Get('me')
  async findMyDrivers(@Req() req: AuthedRequest) {
    const driverIds = await this.ownerDriversService.findDriverIds(
      req.user.userId,
    );
    return { driverIds };
  }

  @Get('me/owners')
  async findMyOwners(@Req() req: AuthedRequest) {
    const ownerIds = await this.ownerDriversService.findOwnerIds(
      req.user.userId,
    );
    return { ownerIds };
  }

  @Delete('me/drivers/:driverId')
  async removeMyDriver(
    @Req() req: AuthedRequest,
    @Param('driverId', ParseObjectIdPipe) driverId: string,
  ) {
    const ownerDrivers = await this.ownerDriversService.removeDriver(
      req.user.userId,
      driverId,
    );
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  // ----------------admin----------------

  @UseGuards(AdminKeyGuard)
  @Post('admin')
  async create(@Body() createOwnerDriversDto: CreateOwnerDriversDto) {
    const ownerDrivers = await this.ownerDriversService.create(
      createOwnerDriversDto,
    );
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @UseGuards(AdminKeyGuard)
  @Get('admin')
  async findAll(@Query() query: CursorQueryDto) {
    const page = await this.ownerDriversService.findPage(query);
    return mapPage(page, (entity) => OwnerDriversMapper.toResponseDto(entity));
  }

  @UseGuards(AdminKeyGuard)
  @Get('admin/owner/:ownerId')
  async findByOwnerId(@Param('ownerId', ParseObjectIdPipe) ownerId: string) {
    const ownerDrivers = await this.ownerDriversService.findByOwnerId(ownerId);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @UseGuards(AdminKeyGuard)
  @Get('admin/:id')
  async findOne(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerDrivers = await this.ownerDriversService.findOne(id);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }

  @UseGuards(AdminKeyGuard)
  @Post('admin/owner/:ownerId/drivers')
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

  @UseGuards(AdminKeyGuard)
  @Delete('admin/owner/:ownerId/drivers/:driverId')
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

  @UseGuards(AdminKeyGuard)
  @Delete('admin/:id')
  async remove(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerDrivers = await this.ownerDriversService.remove(id);
    return OwnerDriversMapper.toResponseDto(ownerDrivers);
  }
}
