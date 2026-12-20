import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, Menu, OwnerOnly } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ownerStore } from '../auth/owner-store';
import {
  AcctSettingsDto,
  BillQueryDto,
  IssueDto,
  ManualBillDto,
  PayDto,
  PeriodDto,
} from './billing.dto';
import { BillingService } from './billing.service';

/** 본사: 회계 메뉴 (로열티 · 물류비 · 오픈비 청구, 입금, 미수금, 세금계산서) */
@Controller('api/v1/billing')
export class BillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('summary')
  @Menu('acct', 'READ')
  summary() {
    return this.billing.summary();
  }

  @Get('settings')
  @Menu('acct', 'READ')
  settings() {
    return this.billing.settings();
  }

  @Put('settings')
  @Menu('acct', 'WRITE')
  saveSettings(@CurrentUser() actor: AuthUser, @Body() d: AcctSettingsDto) {
    return this.billing.saveSettings(actor, d);
  }

  @Get('royalty')
  @Menu('acct', 'READ')
  royalty(@Query() q: PeriodDto) {
    return this.billing.royaltyRows(q.period);
  }

  @Get('supply')
  @Menu('acct', 'READ')
  supply(@Query() q: PeriodDto) {
    return this.billing.supplyRows(q.period);
  }

  @Post('issue')
  @Menu('acct', 'WRITE')
  issue(@CurrentUser() actor: AuthUser, @Body() d: IssueDto) {
    return this.billing.issue(actor, d.kind, d.period, d.storeId);
  }

  @Post('manual')
  @Menu('acct', 'WRITE')
  manual(@CurrentUser() actor: AuthUser, @Body() d: ManualBillDto) {
    return this.billing.issueManual(actor, d);
  }

  @Get('bills')
  @Menu('acct', 'READ')
  list(@Query() q: BillQueryDto) {
    return this.billing.list(q);
  }

  @Get('receivables')
  @Menu('acct', 'READ')
  receivables() {
    return this.billing.receivables();
  }

  @Get('tax')
  @Menu('acct', 'READ')
  tax(@Query() q: PeriodDto) {
    return this.billing.taxRows(q.period);
  }

  @Get('bills/:id')
  @Menu('acct', 'READ')
  detail(@Param('id') id: string) {
    return this.billing.detail(id);
  }

  @Post('bills/:id/pay')
  @Menu('acct', 'WRITE')
  pay(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: PayDto,
  ) {
    return this.billing.pay(actor, id, d);
  }

  @Post('bills/:id/unpay')
  @Menu('acct', 'WRITE')
  unpay(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.billing.unpay(actor, id);
  }

  @Post('bills/:id/send')
  @Menu('acct', 'WRITE')
  send(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.billing.send(actor, id);
  }

  @Post('bills/:id/cancel')
  @Menu('acct', 'WRITE')
  cancel(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.billing.cancel(actor, id);
  }
}

/** 점주 포털: 정산 탭 */
@Controller('api/v1/owner/settle')
@OwnerOnly()
export class OwnerSettleController {
  constructor(private readonly billing: BillingService) {}

  @Get()
  settle(@CurrentUser() actor: AuthUser, @Query('storeId') storeId?: string) {
    return this.billing.ownerSettle(ownerStore(actor, storeId));
  }
}
