import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  GrowthQueryDto,
  IgLocationDto,
  ImportReviewsDto,
  InboxQueryDto,
  MetricDto,
  MetricQueryDto,
  MktSettingsDto,
  ReplyDto,
  ReviewAnalysisDto,
  SocialAccountDto,
} from './mkt.dto';
import { MktService } from './mkt.service';
import { ReviewAnalysisService } from './review-analysis.service';
import { SnsService } from './sns.service';

/** 본사: 마케팅 메뉴 (리뷰 · 댓글 수신함, 답글 승인, 지표, SNS 계정) */
@Controller('api/v1/mkt')
export class MktController {
  constructor(
    private readonly mkt: MktService,
    private readonly sns: SnsService,
    private readonly analysis: ReviewAnalysisService,
  ) {}

  /** AI 리뷰 분석 (매장 · 전체). running 이면 지금 만드는 중 */
  @Get('review-analysis')
  @Menu('mkt', 'READ')
  reviewAnalysis(@Query() q: ReviewAnalysisDto) {
    return this.analysis.get(q.storeId || null);
  }

  /** 다시 분석: 뒤에서 돌리고 바로 돌려준다 */
  @Post('review-analysis')
  @Menu('mkt', 'WRITE')
  analyzeReviews(@CurrentUser() actor: AuthUser, @Body() d: ReviewAnalysisDto) {
    return this.analysis.start(d.storeId || null, actor.id);
  }

  /** 인스타 · 스레드 탭 */
  @Get('sns/:platform')
  @Menu('mkt', 'READ')
  snsView(@Param('platform') platform: string) {
    return this.sns.view(platform === 'threads' ? 'threads' : 'instagram');
  }

  /** 지금 수집 */
  @Post('sns/sync')
  @Menu('mkt', 'WRITE')
  snsSync() {
    return this.sns.collect();
  }

  @Get('summary')
  @Menu('mkt', 'READ')
  summary() {
    return this.mkt.summary();
  }

  @Get('growth')
  @Menu('mkt', 'READ')
  growth(@Query() q: GrowthQueryDto) {
    return this.mkt.growth(q.unit, q.storeId);
  }

  @Get('inbox')
  @Menu('mkt', 'READ')
  inbox(@Query() q: InboxQueryDto) {
    return this.mkt.inbox(q);
  }

  @Put('inbox/:id/reply')
  @Menu('mkt', 'WRITE')
  saveReply(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: ReplyDto,
  ) {
    return this.mkt.saveReply(actor, id, d.body);
  }

  @Post('inbox/:id/draft')
  @Menu('mkt', 'WRITE')
  draftReply(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.mkt.draftReply(actor, id);
  }

  @Post('inbox/:id/approve')
  @Menu('mkt', 'WRITE')
  approve(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: Partial<ReplyDto>,
  ) {
    return this.mkt.requestApproval(actor, id, d?.body);
  }

  @Post('inbox/:id/posted')
  @Menu('mkt', 'WRITE')
  posted(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.mkt.markPosted(actor, id);
  }

  /** 즉시 올리기 (승인함 없이) */
  @Post('inbox/:id/post')
  @Menu('mkt', 'WRITE')
  postNow(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: Partial<ReplyDto>,
  ) {
    return this.mkt.postNow(actor, id, d?.body);
  }

  /** 올리기 기록 · 실패 사유 */
  @Get('inbox/:id/attempts')
  @Menu('mkt', 'READ')
  attempts(@Param('id') id: string) {
    return this.mkt.attempts(id);
  }

  /** '직접 등록함' 되돌리기 */
  @Post('inbox/:id/unposted')
  @Menu('mkt', 'WRITE')
  unposted(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.mkt.unmarkPosted(actor, id);
  }

  @Post('reviews/import')
  @Menu('mkt', 'WRITE')
  importReviews(@CurrentUser() actor: AuthUser, @Body() d: ImportReviewsDto) {
    return this.mkt.importReviews(actor, d);
  }

  @Get('metrics')
  @Menu('mkt', 'READ')
  metrics(@Query() q: MetricQueryDto) {
    return this.mkt.metrics(q.from, q.to);
  }

  @Post('metrics')
  @Menu('mkt', 'WRITE')
  saveMetric(@CurrentUser() actor: AuthUser, @Body() d: MetricDto) {
    return this.mkt.saveMetric(actor, d);
  }

  @Get('settings')
  @Menu('mkt', 'READ')
  settings() {
    return this.mkt.settings();
  }

  /** 네이버 리뷰 자동 답글 매장별 설정 창: 매장마다 답글을 달 수 있는지 (플레이스 주소 · 스마트플레이스 로그인) */
  @Get('nv-auto/stores')
  @Menu('mkt', 'READ')
  nvAutoStores() {
    return this.mkt.nvAutoStores();
  }

  @Put('settings')
  @Menu('mkt', 'WRITE')
  saveSettings(@CurrentUser() actor: AuthUser, @Body() d: MktSettingsDto) {
    return this.mkt.saveSettings(actor, d);
  }

  @Get('accounts')
  @Menu('mkt', 'READ')
  accounts() {
    return this.mkt.accounts();
  }

  @Post('accounts')
  @Menu('mkt', 'WRITE')
  addAccount(@CurrentUser() actor: AuthUser, @Body() d: SocialAccountDto) {
    return this.mkt.saveAccount(actor, d);
  }

  @Patch('accounts/:id')
  @Menu('mkt', 'WRITE')
  editAccount(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: SocialAccountDto,
  ) {
    return this.mkt.saveAccount(actor, d, id);
  }

  /** 인스타 위치 태그: 이 계정 설정 · 자동으로 쓸 장소 */
  @Get('ig-location')
  @Menu('mkt', 'READ')
  igLocation(@Query('handle') handle = '') {
    return this.mkt.igLocation(handle);
  }

  @Put('ig-location')
  @Menu('mkt', 'WRITE')
  saveIgLocation(@CurrentUser() actor: AuthUser, @Body() d: IgLocationDto) {
    return this.mkt.saveIgLocation(actor, d);
  }

  @Delete('accounts/:id')
  @Menu('mkt', 'WRITE')
  @HttpCode(204)
  removeAccount(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.mkt.removeAccount(actor, id);
  }
}
