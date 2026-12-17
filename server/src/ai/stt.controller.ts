import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Menu } from '../auth/auth.decorators';
import { SttService } from './stt.service';

export class SttDto {
  /** WAV(16kHz 모노) base64 */
  @IsString() @MaxLength(900_000) audio!: string;
  @IsOptional() @IsString() @MaxLength(40) mime?: string;
  /** wake: '깍두기야' 기다릴 때, cmd: 부른 뒤 명령 */
  @IsOptional() @IsIn(['wake', 'cmd']) mode?: 'wake' | 'cmd';
}

/** 깍두기 호출 받아쓰기. 브라우저 받아쓰기가 없는 앱 · 아이폰에서 쓴다 */
@Controller('api/v1/ai/stt')
@Menu('ai', 'READ')
export class SttController {
  constructor(private readonly stt: SttService) {}

  @Post()
  @HttpCode(200)
  transcribe(@Body() d: SttDto) {
    return this.stt.transcribe(d.audio, d.mime ?? 'audio/wav', d.mode ?? 'cmd');
  }
}
