import { Controller, Get } from '@nestjs/common';
import { byStoreCode } from '../common/sort';
import { PrismaService } from '../prisma/prisma.service';

/** 매장 목록(본사). 매장 관리 화면은 2단계에서 이 모듈을 키운다 */
@Controller('api/v1/stores')
export class StoresController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list() {
    const rows = await this.prisma.store.findMany({
      select: { id: true, code: true, name: true, type: true, status: true },
    });
    return rows.sort(byStoreCode);
  }
}
