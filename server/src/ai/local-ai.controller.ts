import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Public } from '../auth/auth.decorators';
import { CollectorGuard } from '../collector/collector.guard';
import { LocalAiService } from './local-ai.service';

class WorkerDto {
  @IsString() @Length(1, 60) worker!: string;
}
class AiLeaseDto extends WorkerDto {
  @IsOptional() @IsInt() @Min(1) @Max(5) max?: number;
}
class AiToolDto extends WorkerDto {
  @IsString() @Length(1, 80) name!: string;
  @IsOptional() input?: unknown;
}
class AiFileDto extends WorkerDto {
  @IsInt() @Min(0) @Max(20) i!: number;
}
class AiDoneDto extends WorkerDto {
  @IsString() @MaxLength(60_000) text!: string;
  @IsOptional() @IsString() @MaxLength(80) model?: string;
  @IsOptional() @IsObject() usage?: {
    input?: number;
    output?: number;
    cache?: number;
    cacheWrite?: number;
    costUsd?: number;
    ms?: number;
  };
}
class AiFailDto extends WorkerDto {
  @IsString() @MaxLength(1000) error!: string;
  @IsOptional() @IsBoolean() retry?: boolean;
}

/**
 * 맥미니 로컬 AI 작업자 전용 (COLLECTOR_TOKEN). 규격: the-besir-collector/docs/CONTRACT.md 'AI 작업'
 * 할 일 받기 → (도구 · 첨부 묻기) → 답 보내기.
 */
@Controller('api/v1/collector/ai')
@Public()
@UseGuards(CollectorGuard)
export class LocalAiController {
  constructor(private readonly svc: LocalAiService) {}

  @Post('lease')
  @HttpCode(200)
  lease(@Body() d: AiLeaseDto) {
    return this.svc.lease(d.worker, d.max ?? 1);
  }

  @Post('jobs/:id/tool')
  @HttpCode(200)
  tool(@Param('id') id: string, @Body() d: AiToolDto) {
    return this.svc.tool(d.worker, id, d.name, d.input);
  }

  @Post('jobs/:id/file')
  @HttpCode(200)
  file(@Param('id') id: string, @Body() d: AiFileDto) {
    return this.svc.file(d.worker, id, d.i);
  }

  @Post('jobs/:id/done')
  @HttpCode(200)
  done(@Param('id') id: string, @Body() d: AiDoneDto) {
    return this.svc.done(d.worker, id, {
      text: d.text,
      model: d.model,
      usage: d.usage,
    });
  }

  @Post('jobs/:id/fail')
  @HttpCode(200)
  fail(@Param('id') id: string, @Body() d: AiFailDto) {
    return this.svc.fail(d.worker, id, d.error, d.retry ?? false);
  }
}
