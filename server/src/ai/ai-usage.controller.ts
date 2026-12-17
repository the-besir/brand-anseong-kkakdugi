import { Controller, Get, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsOptional } from 'class-validator';
import { Menu } from '../auth/auth.decorators';
import { AiUsageService } from './ai-usage.service';

class UsageQuery {
  @IsOptional() @Type(() => Number) @IsIn([7, 30, 90]) days?: number;
}

/** AI 비서 > 사용량 */
@Controller('api/v1/ai/usage')
@Menu('ai', 'READ')
export class AiUsageController {
  constructor(private readonly svc: AiUsageService) {}

  @Get()
  get(@Query() q: UsageQuery) {
    return this.svc.report(q.days ?? 30);
  }
}
