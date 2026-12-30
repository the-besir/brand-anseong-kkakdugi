import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { OperatorOnly } from '../auth/auth.decorators';
import { AiUsageService } from './ai-usage.service';

class UsageQuery {
  @IsOptional() @Type(() => Number) @IsIn([7, 30, 90]) days?: number;
}

/** AI 사용량: 관리자(더비서 운영자)만 (HQ_OPERATOR_ONLY) */
@Controller('api/v1/ai/usage')
@OperatorOnly()
export class AiUsageController {
  constructor(private readonly svc: AiUsageService) {}

  @Get()
  get(@Query() q: UsageQuery) {
    return this.svc.report(q.days ?? 30);
  }
}
