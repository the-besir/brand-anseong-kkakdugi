import { Body, Controller, Get, Post } from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import {
  OfficeCommentDto,
  OfficeOrderDto,
  OfficeUploadDto,
} from './office.dto';
import { OfficeService } from './office.service';

/** AI 본사(/office) 화면 */
@Controller('api/v1/office')
export class OfficeController {
  constructor(private readonly svc: OfficeService) {}

  /** 오늘의 루틴 실행 · 맥미니 작업 · 승인함 · 업무 지시 (화면이 몇 초마다 읽는다) */
  @Get('feed')
  @Menu('routines', 'READ')
  feed() {
    return this.svc.feed();
  }

  /** 업무 지시. 연결된 AI(Claude · ChatGPT 커넥터)가 가져가 처리한다 */
  @Post('orders')
  @Menu('routines', 'WRITE')
  order(@CurrentUser() actor: AuthUser, @Body() d: OfficeOrderDto) {
    return this.svc.order(actor, d);
  }

  /** 업무 지시 · 코멘트 첨부: 비공개 저장소에 올릴 서명 주소를 준다 */
  @Post('files')
  @Menu('routines', 'READ')
  upload(@CurrentUser() actor: AuthUser, @Body() d: OfficeUploadDto) {
    return this.svc.upload(actor, d);
  }

  @Post('comments')
  @Menu('routines', 'READ')
  comment(@CurrentUser() actor: AuthUser, @Body() d: OfficeCommentDto) {
    return this.svc.comment(actor, d);
  }
}
