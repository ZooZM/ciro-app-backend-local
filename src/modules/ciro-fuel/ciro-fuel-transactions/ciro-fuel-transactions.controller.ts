import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionMapper } from './mapper/ciro-fuel-transaction.mapper';

interface AuthedRequest {
  user: { userId: string };
}

@UseGuards(JwtAuthGuard)
@Controller('ciro-fuel-transactions')
export class CiroFuelTransactionsController {
  constructor(
    private readonly ciroFuelTransactionsService: CiroFuelTransactionsService,
  ) {}

  // ----------------admin----------------

  @UseGuards(AdminKeyGuard)
  @Get('admin/owner/:id')
  async findAllByOwnerId(@Param('id', ParseObjectIdPipe) id: string) {
    const transactions =
      await this.ciroFuelTransactionsService.findAllByOwnerId(id);
    return CiroFuelTransactionMapper.toResponseDtos(transactions);
  }

  @UseGuards(AdminKeyGuard)
  @Get('admin/:id')
  async adminFindById(@Param('id') id: string) {
    const transaction = await this.ciroFuelTransactionsService.findById(id);
    return CiroFuelTransactionMapper.toResponseDto(transaction);
  }

  // ----------------user----------------

  /** Fuel the caller paid for as the car owner. */
  @Get('me')
  async findMine(@Req() req: AuthedRequest) {
    const transactions =
      await this.ciroFuelTransactionsService.findAllByOwnerId(req.user.userId);
    return CiroFuelTransactionMapper.toResponseDtos(transactions);
  }

  /** Fuel the caller pumped as the driver. */
  @Get('me/driven')
  async findDriven(@Req() req: AuthedRequest) {
    const transactions =
      await this.ciroFuelTransactionsService.findAllByDriverId(req.user.userId);
    return CiroFuelTransactionMapper.toResponseDtos(transactions);
  }

  // Transaction ids are UUIDs, not ObjectIds.
  @Get(':id')
  async findById(@Req() req: AuthedRequest, @Param('id') id: string) {
    const transaction = await this.ciroFuelTransactionsService.findByIdFor(
      id,
      req.user.userId,
    );
    return CiroFuelTransactionMapper.toResponseDto(transaction);
  }
}
