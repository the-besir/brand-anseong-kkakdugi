import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  CopyFixedDto,
  ExpenseDto,
  ExpenseQueryDto,
  InputKeyDto,
  LogiQueryDto,
} from './acct.dto';
import { AcctService } from './acct.service';

/** 본사: 회계 메뉴의 비용 · 물류 수익 · 손익 입력값 */
@Controller('api/v1/acct')
export class AcctController {
  constructor(private readonly acct: AcctService) {}

  @Get('expenses')
  @Menu('acct', 'READ')
  expenses(@Query() q: ExpenseQueryDto) {
    return this.acct.expenses(q);
  }

  @Get('expenses/totals')
  @Menu('acct', 'READ')
  totals(@Query() q: ExpenseQueryDto) {
    return this.acct.expenseTotals(q.from ?? '0000-01', q.to ?? '9999-12');
  }

  @Post('expenses')
  @Menu('acct', 'WRITE')
  add(@CurrentUser() actor: AuthUser, @Body() d: ExpenseDto) {
    return this.acct.addExpense(actor, d);
  }

  @Post('expenses/copy-fixed')
  @Menu('acct', 'WRITE')
  copyFixed(@CurrentUser() actor: AuthUser, @Body() d: CopyFixedDto) {
    return this.acct.copyFixed(actor, d.period);
  }

  @Delete('expenses/:id')
  @Menu('acct', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.acct.removeExpense(actor, id);
  }

  @Get('inputs')
  @Menu('acct', 'READ')
  inputs() {
    return this.acct.inputs();
  }

  @Put('inputs/:key')
  @Menu('acct', 'WRITE')
  saveInput(
    @CurrentUser() actor: AuthUser,
    @Param() p: InputKeyDto,
    @Body() body: { value?: unknown },
  ) {
    return this.acct.saveInput(actor, p.key, body?.value);
  }

  @Get('logi')
  @Menu('acct', 'READ')
  logi(@Query() q: LogiQueryDto) {
    return this.acct.logi(q.from, q.to, q.est);
  }
}
