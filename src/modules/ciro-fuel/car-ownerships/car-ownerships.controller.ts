import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { CarOwnershipsService } from './car-ownerships.service';
import { CreateCarOwnershipDto } from './dto/create-car-ownership.dto';
import { UpdateCarOwnershipDto } from './dto/update-car-ownership.dto';
import { TransferCarOwnershipDto } from './dto/transfer-car-ownership.dto';
import { CarOwnershipMapper } from './mapper/car-ownership.mapper';
import { CarTransferRequestsService } from './transfer-requests/car-transfer-requests.service';
import { CarTransferRequestMapper } from './transfer-requests/mapper/car-transfer-request.mapper';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import type { AuthedRequest } from '../common/authed-request';
import { CursorQueryDto, mapPage } from '../common/pagination';

@UseGuards(JwtAuthGuard)
@Controller('car-ownerships')
export class CarOwnershipsController {
  constructor(
    private readonly carOwnershipsService: CarOwnershipsService,
    private readonly transferRequestsService: CarTransferRequestsService,
  ) {}

  // ----------------user----------------

  @Get('me')
  async findMine(@Req() req: AuthedRequest, @Query() query: CursorQueryDto) {
    const page = await this.carOwnershipsService.findPageByOwnerId(
      req.user.userId,
      query,
    );
    return mapPage(page, (ownership) =>
      CarOwnershipMapper.toResponseDto(ownership),
    );
  }

  /** Main owner only. Sends a transfer request the new owner must accept. */
  @Post('car/:carId/transfer')
  async transfer(
    @Req() req: AuthedRequest,
    @Param('carId', ParseObjectIdPipe) carId: string,
    @Body() transferCarOwnershipDto: TransferCarOwnershipDto,
  ) {
    const request = await this.transferRequestsService.create(
      carId,
      req.user.userId,
      transferCarOwnershipDto,
    );
    return CarTransferRequestMapper.toResponseDto(request);
  }

  @Get('transfers/me/sent')
  async findSentTransfers(
    @Req() req: AuthedRequest,
    @Query() query: CursorQueryDto,
  ) {
    const page = await this.transferRequestsService.findSentPage(
      req.user.userId,
      query,
    );
    return mapPage(page, (request) =>
      CarTransferRequestMapper.toResponseDto(request),
    );
  }

  @Get('transfers/me/received')
  async findReceivedTransfers(
    @Req() req: AuthedRequest,
    @Query() query: CursorQueryDto,
  ) {
    const page = await this.transferRequestsService.findReceivedPage(
      req.user.userId,
      query,
    );
    return mapPage(page, (request) =>
      CarTransferRequestMapper.toResponseDto(request),
    );
  }

  @Patch('transfers/:id/accept')
  async acceptTransfer(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const request = await this.transferRequestsService.acceptTransfer(
      id,
      req.user.userId,
    );
    return CarTransferRequestMapper.toResponseDto(request);
  }

  @Patch('transfers/:id/reject')
  async rejectTransfer(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const request = await this.transferRequestsService.rejectTransfer(
      id,
      req.user.userId,
    );
    return CarTransferRequestMapper.toResponseDto(request);
  }

  /** The sender cancels a pending request. */
  @Delete('transfers/:id')
  async cancelTransfer(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const request = await this.transferRequestsService.cancelTransfer(
      id,
      req.user.userId,
    );
    return CarTransferRequestMapper.toResponseDto(request);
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

  /** Moves the car at once, with no request. Returns the new ownership. */
  @UseGuards(AdminKeyGuard)
  @Post('admin/car/:carId/transfer')
  async adminTransfer(
    @Param('carId', ParseObjectIdPipe) carId: string,
    @Body() transferCarOwnershipDto: TransferCarOwnershipDto,
  ) {
    const ownership = await this.transferRequestsService.adminTransfer(
      carId,
      transferCarOwnershipDto,
    );
    return CarOwnershipMapper.toResponseDto(ownership);
  }

  @UseGuards(AdminKeyGuard)
  @Get('owner/:id')
  async findAllByOwnerId(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: CursorQueryDto,
  ) {
    const page = await this.carOwnershipsService.findPageByOwnerId(id, query);
    return mapPage(page, (ownership) =>
      CarOwnershipMapper.toResponseDto(ownership),
    );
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
