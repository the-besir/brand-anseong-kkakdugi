import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async check() {
    const db = await this.prisma.$queryRaw`SELECT 1`
      .then(() => 'ok' as const)
      .catch(() => 'down' as const);
    return { ok: db === 'ok', db };
  }
}
