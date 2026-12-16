import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { FuelPricesService } from './fuel-prices.service';
import { UpdateFuelPricesDto } from './dto/update-fuel-prices.dto';
import { FuelPricesMapper } from './mapper/fuel-prices.mapper';

@UseGuards(JwtAuthGuard)
@Controller('fuel-prices')
export class FuelPricesController {
  constructor(private readonly fuelPricesService: FuelPricesService) {}

  @UseGuards(JwtAuthGuard)
  @Get()
  async getFuelPrices() {
    const fuelPrices = await this.fuelPricesService.getCurrent();
    return FuelPricesMapper.toResponseDto(fuelPrices);
  }

  @UseGuards(AdminKeyGuard)
  @Put()
  async updateFuelPrices(@Body() updateData: UpdateFuelPricesDto) {
    const fuelPrices = await this.fuelPricesService.update(updateData);
    return FuelPricesMapper.toResponseDto(fuelPrices);
  }
}
