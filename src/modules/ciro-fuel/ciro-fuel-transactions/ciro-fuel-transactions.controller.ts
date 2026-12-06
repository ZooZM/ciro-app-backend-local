import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { Self, SelfGuard } from '../guards/self.guard';
import { TransactionPartyGuard } from '../guards/resource-guards';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionMapper } from './mapper/ciro-fuel-transaction.mapper';

@Controller('ciro-fuel-transactions')
export class CiroFuelTransactionsController {
  constructor(
    private readonly ciroFuelTransactionsService: CiroFuelTransactionsService,
  ) {}

  @UseGuards(JwtAuthGuard, SelfGuard)
  @Self('param', 'id')
  @Get('owner/:id')
  async findAllByOwnerId(@Param('id') id: string) {
    const transactions =
      await this.ciroFuelTransactionsService.findAllByOwnerId(id);
    return CiroFuelTransactionMapper.toResponseDtos(transactions);
  }

  @UseGuards(JwtAuthGuard, TransactionPartyGuard)
  @Get(':id')
  async findById(@Param('id') id: string) {
    const transaction =
      await this.ciroFuelTransactionsService.findDetailById(id);
    return CiroFuelTransactionMapper.toDetailResponseDto(transaction);
  }
}
