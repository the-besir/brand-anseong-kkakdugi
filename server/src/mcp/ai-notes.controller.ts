import { Controller, Delete, Get, Param, Query } from '@nestjs/common';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

/** AI 연결 관련 콘솔 API: AI 가 남긴 요약, 내 AI 연결 */
@Controller('api/v1/ai')
export class AiNotesController {
  constructor(private readonly prisma: PrismaService) {}

  /** 오늘의 브리핑 화면: 그 날짜 · 종류의 최신 AI 요약 */
  @Get('notes/latest')
  @Menu('brief', 'READ')
  async latest(@Query('kind') kind: string, @Query('date') date: string) {
    const n = await this.prisma.aiNote.findFirst({
      where: { kind, date },
      orderBy: { createdAt: 'desc' },
    });
    return n ?? null;
  }

  /** 내 계정으로 연결된 AI (Claude · ChatGPT 커넥터) */
  @Get('connections')
  async connections(@CurrentUser() user: AuthUser) {
    const grants = await this.prisma.mcpGrant.findMany({
      where: {
        userId: user.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    const clients = await this.prisma.mcpClient.findMany({
      where: { id: { in: [...new Set(grants.map((g) => g.clientId))] } },
      select: { id: true, name: true },
    });
    const name = new Map(clients.map((c) => [c.id, c.name]));
    // 갱신할 때마다 줄이 새로 생기므로 클라이언트마다 하나로 묶는다
    const by = new Map<string, (typeof grants)[number]>();
    for (const g of grants) if (!by.has(g.clientId)) by.set(g.clientId, g);
    return {
      url: process.env.MCP_URL
        ? `${process.env.MCP_URL.replace(/\/+$/, '')}/mcp`
        : null,
      connections: [...by.values()].map((g) => ({
        clientId: g.clientId,
        name: name.get(g.clientId) ?? 'AI',
        since: g.createdAt,
        lastUsedAt: g.lastUsedAt,
      })),
    };
  }

  /** 연결 끊기: 그 AI 의 내 갱신 토큰을 모두 끊는다 (접근 토큰은 1시간 안에 끝난다) */
  @Delete('connections/:clientId')
  async revoke(
    @CurrentUser() user: AuthUser,
    @Param('clientId') clientId: string,
  ) {
    const r = await this.prisma.mcpGrant.updateMany({
      where: { userId: user.id, clientId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true, revoked: r.count };
  }
}
