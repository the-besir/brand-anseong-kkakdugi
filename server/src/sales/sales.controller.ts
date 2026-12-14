import { Controller, Get, Query } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { kstDate } from '../common/kst';
import { SalesService } from './sales.service';

@Controller('api/v1/sales')
@Menu('sales', 'READ')
export class SalesController {
  constructor(private readonly sales: SalesService) {}

  @Get('monthly')
  monthly(@Query('year') year?: string) {
    return this.sales.monthly(Number(year ?? kstDate().slice(0, 4)));
  }

  @Get('daily')
  daily(@Query('month') month?: string) {
    return this.sales.daily(month ?? kstDate().slice(0, 7));
  }
}
