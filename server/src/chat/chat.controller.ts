import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { IsString, Length } from 'class-validator';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ChatService } from './chat.service';

export class ChatSendDto {
  @IsString() @Length(1, 2000) text!: string;
}

/** AI 비서 대화 (계정마다 따로). 답은 뒤에서 쓰고 화면이 몇 초마다 목록을 다시 읽는다 */
@Controller('api/v1/ai/chat')
@Menu('ai', 'READ')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.chat.list(user);
  }

  @Post()
  send(@CurrentUser() user: AuthUser, @Body() d: ChatSendDto) {
    return this.chat.send(user, d.text);
  }

  /** 승인 대기 일 실행. 발주는 발주 수정 권한, 일정은 캘린더 수정 권한이 따로 필요하다 */
  @Post(':id/run')
  run(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.run(user, id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.chat.remove(user, id);
  }
}
