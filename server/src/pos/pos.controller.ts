import { Body, Controller, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { Menu } from '../auth/auth.decorators';
import { PosService } from './pos.service';

class CollectDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsOptional() @IsString() storeId?: string;
  @IsOptional() @IsIn(['okpos', 'kiwoom']) vendor?: 'okpos' | 'kiwoom';
}

/** POS 매출 수집을 손으로 돌린다 (빠진 날 다시 받기 · 계정 저장 후 확인). 작업으로 만들어 처리기가 처리한다 */
@Controller('api/v1/pos')
export class PosController {
  constructor(private readonly pos: PosService) {}

  @Post('collect')
  @Menu('conn', 'WRITE')
  collect(@Body() d: CollectDto) {
    return this.pos.enqueueDaily(d.date, 'manual', d.storeId, d.vendor);
  }
}
