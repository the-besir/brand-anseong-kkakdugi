import { Body, Controller, Post } from '@nestjs/common';
import { IsOptional, Matches } from 'class-validator';
import { Menu } from '../auth/auth.decorators';
import { JetteService } from './jette.service';

class CollectDto {
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
}

/** 제때 발주를 손으로 받는다 (계정 저장 후 확인 · 빠진 기간 다시 받기). from · to 는 배송일 */
@Controller('api/v1/jette')
export class JetteController {
  constructor(private readonly jette: JetteService) {}

  @Post('collect')
  @Menu('conn', 'WRITE')
  async collect(@Body() d: CollectDto) {
    const job = await this.jette.enqueue(d.from, d.to);
    return { id: job.id };
  }
}
