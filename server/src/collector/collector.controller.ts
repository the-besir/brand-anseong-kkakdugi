import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Menu, OperatorOnly, Public } from '../auth/auth.decorators';
import {
  AnswerDto,
  AskDto,
  ChallengeAnswerDto,
  ChallengeDto,
  OpenubCodeDto,
  DoneDto,
  FailDto,
  HeartbeatDto,
  LeaseDto,
  MacCheckDto,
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

  /** 수집기: 작업 중 사람에게 물을 것을 남긴다 (오픈업 인증번호) */
  @Post('jobs/:id/ask')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  ask(@Param('id') id: string, @Body() d: AskDto) {
    return this.svc.ask(d.worker, id, d.question);
  }

  /** 수집기: 사람이 넣은 답을 받아 간다 (없으면 answer null) */
  @Post('jobs/:id/answer')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  answer(@Param('id') id: string, @Body() d: AnswerDto) {
    return this.svc.answer(d.worker, id);
  }

  /** 수집기: 로그인 중 만난 추가 인증(자동입력 방지 문자 · 휴대폰 승인)을 본사 화면에 띄운다 */
  @Post('jobs/:id/challenge')
  @Public()
  @UseGuards(CollectorGuard)
  @HttpCode(200)
  challenge(@Param('id') id: string, @Body() d: ChallengeDto) {
    return this.svc.postChallenge(d.worker, id, d);
  }

  /** 수집기: 본사 화면에서 넣은 답 (없으면 answer null, 끝났으면 canceled) */
  @Get('jobs/:id/challenge')
  @Public()
  @UseGuards(CollectorGuard)
  challengeAnswer(@Param('id') id: string) {
    return this.svc.challengeAnswer(id);
  }

  /** 본사 화면: 맥미니에서 오픈업 로그인 시작 (휴대폰 인증번호) */
  @Post('openub/login')
  @OperatorOnly()
  @HttpCode(200)
  openubLogin() {
    return this.svc.openubLogin();
  }

  /** 본사 화면: 오픈업 로그인 진행 (인증번호를 기다리는 중인지) */
  @Get('openub/login/:jobId')
  @OperatorOnly()
  openubLoginStatus(@Param('jobId') id: string) {
    return this.svc.openubLoginStatus(id);
  }

  /** 본사 화면: 휴대폰으로 받은 오픈업 인증번호 */
  @Post('openub/login/:jobId/code')
  @OperatorOnly()
  @HttpCode(200)
  openubCode(@Param('jobId') id: string, @Body() d: OpenubCodeDto) {
    return this.svc.openubCode(id, d.code);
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

  /** 네이버 개발사 계정이 관리하는 업체 확인 (맥미니가 스마트플레이스 업체 목록을 읽음) */
  @Post('naver/bizes')
  @Menu('mkt', 'WRITE')
  @HttpCode(200)
  bizes() {
    return this.svc.requestBizes();
  }

  /** 매장마다 플레이스 아이디 · 개발사 계정 관리 여부 */
  @Get('naver/bizes')
  @Menu('mkt', 'READ')
  bizStatus() {
    return this.svc.bizStatus();
  }

  /** 본사 계정 화면: 맥미니의 이 계정 네이버 로그인이 살아 있는지 확인 (로그인은 하지 않음) */
  @Post('login/check')
  @Menu('mkt', 'WRITE')
  @HttpCode(200)
  check(@Body() d: MacCheckDto) {
    return this.svc.requestCheck(d.scope);
  }

  @Get('login/:jobId')
  @Menu('mkt', 'READ')
  loginStatus(@Param('jobId') id: string) {
    return this.svc.loginStatus(id);
  }

  /** 본사 계정 화면: 네이버 보안 확인(자동입력 방지 문자) 답을 맥미니에 전한다 */
  @Post('login/:jobId/challenge')
  @Menu('mkt', 'WRITE')
  @HttpCode(200)
  loginChallenge(@Param('jobId') id: string, @Body() d: ChallengeAnswerDto) {
    return this.svc.answerChallenge(id, d.answer);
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
