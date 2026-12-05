import { Body, Controller, Get, Put } from '@nestjs/common';
import { FuelPricesService } from './fuel-prices.service';
import { UpdateFuelPricesDto } from './dto/update-fuel-prices.dto';
import { FuelPricesMapper } from './mapper/fuel-prices.mapper';

@Controller('fuel-prices')
export class FuelPricesController {
  constructor(private readonly fuelPricesService: FuelPricesService) {}

  @Get()
  async getFuelPrices() {
    const fuelPrices = await this.fuelPricesService.getCurrent();
    return FuelPricesMapper.toResponseDto(fuelPrices);
  }

  @Put()
  async updateFuelPrices(@Body() updateData: UpdateFuelPricesDto) {
    const fuelPrices = await this.fuelPricesService.update(updateData);
    return fuelPrices ? FuelPricesMapper.toResponseDto(fuelPrices) : null;
  }
}
