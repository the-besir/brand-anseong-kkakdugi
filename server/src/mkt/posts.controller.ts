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
  CaptionsDto,
  PostDraftDto,
  PostDto,
  RetryDto,
  ScheduleDto,
} from './posts.dto';
import { PostsService } from './posts.service';

/** 본사: 마케팅 › 전 매장 게시물 */
@Controller('api/v1/mkt/posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  @Menu('mkt', 'READ')
  list(@Query('limit') limit?: string) {
    return this.posts.list(Number(limit) || 50);
  }

  @Post('draft')
  @Menu('mkt', 'WRITE')
  draft(@CurrentUser() actor: AuthUser, @Body() d: PostDraftDto) {
    return this.posts.draft(d, actor.id);
  }

  @Post('captions')
  @Menu('mkt', 'WRITE')
  captions(@CurrentUser() actor: AuthUser, @Body() d: CaptionsDto) {
    return this.posts.captions(d, actor.id);
  }

  @Get(':id')
  @Menu('mkt', 'READ')
  get(@Param('id') id: string) {
    return this.posts.get(id);
  }

  @Post()
  @Menu('mkt', 'WRITE')
  create(@CurrentUser() actor: AuthUser, @Body() d: PostDto) {
    return this.posts.save(actor, d);
  }

  @Put(':id')
  @Menu('mkt', 'WRITE')
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: PostDto,
  ) {
    return this.posts.save(actor, d, id);
  }

  @Post(':id/schedule')
  @Menu('mkt', 'WRITE')
  schedule(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: ScheduleDto,
  ) {
    return this.posts.schedule(actor, id, d.scheduledAt, d.now);
  }

  @Post(':id/now')
  @Menu('mkt', 'WRITE')
  now(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.posts.publishNow(actor, id);
  }

  @Post(':id/cancel')
  @Menu('mkt', 'WRITE')
  cancel(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.posts.cancel(actor, id);
  }

  @Post(':id/retry')
  @Menu('mkt', 'WRITE')
  retry(
    @CurrentUser() actor: AuthUser,
    @Param('id') id: string,
    @Body() d: RetryDto,
  ) {
    return this.posts.retry(actor, id, d);
  }

  @Delete(':id')
  @Menu('mkt', 'WRITE')
  @HttpCode(204)
  remove(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.posts.remove(actor, id);
  }
}
