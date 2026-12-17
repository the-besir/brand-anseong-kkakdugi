import { Body, Controller, Post } from '@nestjs/common';
import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { CurrentUser, Menu } from '../auth/auth.decorators';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { AiService } from './ai.service';

class BriefSummaryDto {
  @IsIn(['brief.day', 'brief.month']) kind!: 'brief.day' | 'brief.month';
  /** YYYY-MM-DD (월 요약은 그 달 1일) */
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  /** 화면이 만든 브리핑 문장 (매출 · 리뷰 · 발주 · 일정 · 뉴스) */
  @IsString() @MinLength(20) @MaxLength(12000) text!: string;
}

const INSTRUCTIONS = [
  '너는 철판 쭈꾸미 프랜차이즈 "안성깍두기" 본사의 비서 "깍두기"다. 대표가 아침에 30초 안에 읽을 브리핑 요약을 쓴다.',
  '입력은 오늘(또는 이번 달 · 저번 달) 브리핑 문장이다. 거기 있는 사실과 숫자만 쓴다. 없는 숫자 · 원인을 지어내지 않는다.',
  '형식: 3~5줄, 줄마다 한 문장. 줄 머리에 [핵심] [주의] [할 일] 중 하나를 붙인다.',
  '- [핵심]: 매출 흐름 등 가장 중요한 것 1~2줄',
  '- [주의]: 떨어진 매장, 부정 리뷰, 답글 안 단 리뷰, 빠진 자료 등 (있을 때만)',
  '- [할 일]: 오늘 대표가 챙길 것 1~2줄 (일정 포함)',
  '존댓말, 짧게. 머리말 · 맺음말 · 마크다운 없이 줄만.',
].join('\n');

/** 오늘의 브리핑 AI 요약: 서버가 AI 로 쓰고 AiNote 에 남긴다 (화면은 ai/notes/latest 로 읽음) */
@Controller('api/v1/ai/notes')
export class BriefSummaryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
  ) {}

  @Post('brief')
  @Menu('brief', 'READ')
  async brief(@CurrentUser() user: AuthUser, @Body() d: BriefSummaryDto) {
    const r = await this.ai.run({
      task: 'briefing.summary',
      instructions: INSTRUCTIONS,
      input: d.text,
      maxOutputTokens: 800,
      refType: 'AiNote',
      userId: user.id,
    });
    const body = r.text
      .split('\n')
      .map((l) => l.replace(/^[-*•\d.)\s]+(?=\[)/, '').trim())
      .filter(Boolean)
      .slice(0, 6)
      .join('\n');
    return this.prisma.aiNote.create({
      data: {
        kind: d.kind,
        date: d.date,
        title: d.kind === 'brief.day' ? 'AI 요약' : 'AI 월 요약',
        body: body || r.text.trim(),
        by: '깍두기 AI',
        userId: user.id,
      },
    });
  }
}
