import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { LeasedJob } from '@the-besir/shared';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AgentAuthGuard, type AgentRequest } from './agent-auth.guard';
import { AgentJobsService } from './agent-jobs.service';
import { HeartbeatDto, JobFailDto, JobResultDto } from './agent.dto';

/** 맥미니 실행기 전용 API. 실행기가 먼저 연결해 오므로 맥미니에 포트를 열 필요가 없다. */
@Controller('agent/v1')
@UseGuards(AgentAuthGuard)
export class AgentController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: AgentJobsService,
  ) {}

  @Post('heartbeat')
  @HttpCode(204)
  async heartbeat(@Req() req: AgentRequest, @Body() body: HeartbeatDto) {
    await this.prisma.agentNode.update({
      where: { id: req.agentNode.id },
      data: {
        version: body.version,
        capabilities: body.capabilities,
        lastSeenAt: new Date(),
        status: body.running.length ? 'busy' : 'idle',
      },
    });
  }

  /** 작업이 생길 때까지 최대 wait 초 기다린다(롱폴링). 없으면 204. */
  @Get('jobs/next')
  async next(
    @Req() req: AgentRequest,
    @Res({ passthrough: true }) res: Response,
    @Query('wait') wait = '25',
  ): Promise<LeasedJob | undefined> {
    const until = Date.now() + Math.min(Number(wait) || 0, 30) * 1000;
    const kinds = req.agentNode.capabilities;
    for (;;) {
      const job = await this.jobs.lease(req.agentNode.id, kinds);
      if (job) {
        return {
          id: job.id,
          kind: job.kind as LeasedJob['kind'],
          scope: job.scope,
          params: job.params,
          leaseUntil: job.leaseUntil!.toISOString(),
          attempt: job.attempts,
        };
      }
      if (Date.now() >= until) {
        res.status(204);
        return undefined;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  @Post('jobs/:id/extend')
  @HttpCode(204)
  extend(@Req() req: AgentRequest, @Param('id') id: string) {
    return this.jobs.extend(req.agentNode.id, id);
  }

  @Post('jobs/:id/result')
  @HttpCode(204)
  result(
    @Req() req: AgentRequest,
    @Param('id') id: string,
    @Body() body: JobResultDto,
  ) {
    return this.jobs.complete(
      req.agentNode.id,
      id,
      body.result as Prisma.InputJsonValue,
    );
  }

  @Post('jobs/:id/fail')
  @HttpCode(204)
  fail(
    @Req() req: AgentRequest,
    @Param('id') id: string,
    @Body() body: JobFailDto,
  ) {
    return this.jobs.fail(
      req.agentNode.id,
      id,
      body.error,
      body.retryable,
      body.artifacts,
    );
  }
}
