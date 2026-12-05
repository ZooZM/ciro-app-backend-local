import { Controller, Get, Param } from '@nestjs/common';
import { CiroFuelTransactionsService } from './ciro-fuel-transactions.service';
import { CiroFuelTransactionMapper } from './mapper/ciro-fuel-transaction.mapper';

@Controller('ciro-fuel-transactions')
export class CiroFuelTransactionsController {
  constructor(
    private readonly ciroFuelTransactionsService: CiroFuelTransactionsService,
  ) {}

  @Get('owner/:id')
  async findAllByOwnerId(@Param('id') id: string) {
    const transactions =
      await this.ciroFuelTransactionsService.findAllByOwnerId(id);
    return CiroFuelTransactionMapper.toResponseDtos(transactions);
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    const transaction = await this.ciroFuelTransactionsService.findById(id);
    return CiroFuelTransactionMapper.toResponseDto(transaction);
  }
}
