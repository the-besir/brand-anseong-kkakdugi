import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
} from 'class-validator';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { ConsultService } from './consult.service';

export class ConsultUploadDto {
  @IsString() @Length(1, 200) name!: string;
  @IsString() @MaxLength(100) mime!: string;
  @IsInt() @Min(1) size!: number;
}

export class ConsultSendDto {
  @IsString() @MaxLength(20) topic!: string;
  @IsString() @MaxLength(8000) text!: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @IsString({ each: true })
  files?: string[];
}

/** 깍두기 상담: 프랜차이즈 실무 · 법률 자문. 답은 뒤에서 쓰고 화면이 몇 초마다 다시 읽는다 */
@Controller('api/v1/ai/consult')
@Menu('ai', 'READ')
export class ConsultController {
  constructor(private readonly consult: ConsultService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.consult.list(user);
  }

  /** 첨부 올릴 자리 (브라우저가 비공개 저장소에 바로 올린다) */
  @Post('files')
  upload(@CurrentUser() user: AuthUser, @Body() d: ConsultUploadDto) {
    return this.consult.upload(user, d);
  }

  @Post()
  send(@CurrentUser() user: AuthUser, @Body() d: ConsultSendDto) {
    return this.consult.send(user, d);
  }

  @Post(':id/retry')
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.consult.retry(user, id);
  }

  /** 새 상담: 그 주제의 대화를 지운다 */
  @Delete()
  clear(@CurrentUser() user: AuthUser, @Query('topic') topic: string) {
    return this.consult.clear(user, topic ?? '');
  }
}
