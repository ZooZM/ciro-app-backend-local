import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { CarOwnershipsService } from './car-ownerships.service';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import { TransferCarOwnershipDto } from './dto/transfer-car-ownership.dto';
import { CarOwnershipMapper } from './mapper/car-ownership.mapper';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';

interface AuthedRequest {
  user: { userId: string };
}

@UseGuards(JwtAuthGuard)
@Controller('car-ownerships')
export class CarOwnershipsController {
  constructor(private readonly carOwnershipsService: CarOwnershipsService) {}

  // ----------------user----------------

  @Get('me')
  async findMine(@Req() req: AuthedRequest) {
    const ownerships = await this.carOwnershipsService.findAllByOwnerId(
      req.user.userId,
    );
    return ownerships.map(CarOwnershipMapper.toResponseDto);
  }

  @Post('car/:carId/transfer')
  async transfer(
    @Req() req: AuthedRequest,
    @Param('carId', ParseObjectIdPipe) carId: string,
    @Body() transferCarOwnershipDto: TransferCarOwnershipDto,
  ) {
    const ownership = await this.carOwnershipsService.transferMainOwnership(
      carId,
      req.user.userId,
      transferCarOwnershipDto.newOwner,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @Patch(':id')
  async update(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() updateCarOwnershipDto: UpdateCarOwnershipDto,
  ) {
    const ownership = await this.carOwnershipsService.updateOwned(
      id,
      req.user.userId,
      updateCarOwnershipDto,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @Delete(':id')
  async removeMine(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const ownership = await this.carOwnershipsService.removeOwned(
      id,
      req.user.userId,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  // ----------------admin----------------

  @UseGuards(AdminKeyGuard)
  @Post()
  async create(@Body() createCarOwnershipDto: CreateCarOwnershipDto) {
    const ownership = await this.carOwnershipsService.create(
      createCarOwnershipDto,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @UseGuards(AdminKeyGuard)
  @Get('owner/:id')
  async findAllByOwnerId(@Param('id', ParseObjectIdPipe) id: string) {
    const ownerships = await this.carOwnershipsService.findAllByOwnerId(id);
    return ownerships.map(CarOwnershipMapper.toResponseDto);
  }

  @UseGuards(AdminKeyGuard)
  @Get(':id')
  async findById(@Param('id', ParseObjectIdPipe) id: string) {
    const ownership = await this.carOwnershipsService.findById(id);
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @UseGuards(AdminKeyGuard)
  @Delete('admin/:id')
  async remove(@Param('id', ParseObjectIdPipe) id: string) {
    const ownership = await this.carOwnershipsService.remove(id);
    return CarOwnershipMapper.toResponseDto(ownership);
  }
}
