import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Menu, Public } from '../auth/auth.decorators';
import {
  DoneDto,
  FailDto,
  HeartbeatDto,
  LeaseDto,
  MacLoginDto,
  COLLECTOR_KINDS,
  type CollectorKind,
} from './collector.dto';
import { CollectorGuard } from './collector.guard';
import { CollectorService } from './collector.service';

/** 맥미니 수집기 전용 (로그인 대신 COLLECTOR_TOKEN). 규격: the-besir-collector/docs/CONTRACT.md */
@Controller('api/v1/collector')
export class CollectorController {
  constructor(private readonly svc: CollectorService) {}

  @Post('lease')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  lease(@Body() d: LeaseDto) {
    return this.svc.lease(
      d.worker,
      d.kinds.filter((k): k is CollectorKind =>
        (COLLECTOR_KINDS as readonly string[]).includes(k),
      ),
      d.max ?? 5,
    );
  }

  @Post('jobs/:id/done')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  done(@Param('id') id: string, @Body() d: DoneDto) {
    return this.svc.done(d.worker, id, d.result);
  }

  @Post('jobs/:id/fail')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  fail(@Param('id') id: string, @Body() d: FailDto) {
    return this.svc.fail(
      d.worker,
      id,
      d.error,
      d.retry ?? true,
      d.needsLogin ?? false,
    );
  }

  @Post('heartbeat')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  heartbeat(@Body() d: HeartbeatDto) {
    return this.svc.heartbeat(d.worker, d.version, d.profiles);
  }

  /** 본사 계정 화면: 맥미니에서 이 계정으로 네이버 로그인 */
  @Post('login')
  @Menu('mkt', 'WRITE')
  @HttpCode(200)
  login(@Body() d: MacLoginDto) {
    return this.svc.requestLogin(d.scope, d.kind, d.manual);
  }

  @Get('login/:jobId')
  @Menu('mkt', 'READ')
  loginStatus(@Param('jobId') id: string) {
    return this.svc.loginStatus(id);
  }

  /** 본사 계정 화면: 맥미니에 로그인된 계정 */
  @Get('profiles')
  @Menu('mkt', 'READ')
  profiles() {
    return this.svc.profiles();
  }

  /** 본사 화면: 수집기 상태 (마케팅 화면 수집 줄 · 루틴) */
  @Get('status')
  @Menu('mkt', 'READ')
  status() {
    return this.svc.status();
  }
}
