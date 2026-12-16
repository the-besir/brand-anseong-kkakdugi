import { Controller, Get } from '@nestjs/common';
import { Menu } from '../auth/auth.decorators';
import { OfficeService } from './office.service';

/** AI 본사(/office) 화면 */
@Controller('api/v1/office')
export class OfficeController {
  constructor(private readonly svc: OfficeService) {}

  /** 오늘의 루틴 실행 · 맥미니 작업 · 승인함 (화면이 몇 초마다 읽는다) */
  @Get('feed')
  @Menu('routines', 'READ')
  feed() {
    return this.svc.feed();
  }
}
