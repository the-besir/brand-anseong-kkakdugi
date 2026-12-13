import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AgentNode } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';

export type AgentRequest = Request & { agentNode: AgentNode };

export const hashAgentToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

/** 실행기 토큰(Authorization: Bearer)을 확인한다. 토큰 원문은 저장하지 않고 해시만 비교한다. */
@Injectable()
export class AgentAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AgentRequest>();
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException();
    const node = await this.prisma.agentNode.findUnique({
      where: { tokenHash: hashAgentToken(token) },
    });
    if (!node) throw new UnauthorizedException();
    req.agentNode = node;
    return true;
  }
}
