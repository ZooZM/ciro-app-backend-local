import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionMapper } from './mapper/ciro-fuel-transaction.mapper';
import type { AuthedRequest } from '../common/authed-request';
import { CursorQueryDto, mapPage } from '../common/pagination';

@UseGuards(JwtAuthGuard)
@Controller('ciro-fuel-transactions')
export class CiroFuelTransactionsController {
  constructor(
    private readonly ciroFuelTransactionsService: CiroFuelTransactionsService,
  ) {}

  // ----------------admin----------------

  @UseGuards(AdminKeyGuard)
  @Get('admin/owner/:id')
  async findAllByOwnerId(
    @Param('id', ParseObjectIdPipe) id: string,
    @Query() query: CursorQueryDto,
  ) {
    const page = await this.ciroFuelTransactionsService.findPageByOwnerId(
      id,
      query,
    );
    return mapPage(page, (transaction) =>
      CiroFuelTransactionMapper.toAdminResponseDto(transaction),
    );
  }

  // Transaction ids are UUIDs, not ObjectIds.
  @UseGuards(AdminKeyGuard)
  @Get('admin/:id')
  async adminFindById(@Param('id', ParseUUIDPipe) id: string) {
    const transaction = await this.ciroFuelTransactionsService.findById(id);
    return CiroFuelTransactionMapper.toAdminResponseDto(transaction);
  }

  // ----------------user----------------

  /** Fuel the caller paid for as the car owner. */
  @Get('me')
  async findMine(@Req() req: AuthedRequest, @Query() query: CursorQueryDto) {
    const page = await this.ciroFuelTransactionsService.findPageByOwnerId(
      req.user.userId,
      query,
    );
    return mapPage(page, (transaction) =>
      CiroFuelTransactionMapper.toResponseDto(transaction),
    );
  }

  /** Fuel the caller pumped as the driver. */
  @Get('me/driven')
  async findDriven(@Req() req: AuthedRequest, @Query() query: CursorQueryDto) {
    const page = await this.ciroFuelTransactionsService.findPageByDriverId(
      req.user.userId,
      query,
    );
    return mapPage(page, (transaction) =>
      CiroFuelTransactionMapper.toResponseDto(transaction),
    );
  }

  /** B-16: owner or driver only, with car, driver, station and readings. */
  @Get(':id')
  async findById(
    @Req() req: AuthedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const transaction =
      await this.ciroFuelTransactionsService.findDetailByIdFor(
        id,
        req.user.userId,
      );
    return CiroFuelTransactionMapper.toDetailResponseDto(transaction);
  }
}
