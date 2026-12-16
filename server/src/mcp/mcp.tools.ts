import { Injectable } from '@nestjs/common';
import type { Access } from '@prisma/client';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { HQ_MENUS, type HqMenuKey } from '@the-besir/shared';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types';
import { ACCESS_RANK } from '../auth/load-user';
import { ApprovalsService } from '../approvals/approvals.service';
import { kstDate } from '../common/kst';
import { DashboardService } from '../dashboard/dashboard.service';
import { MktService } from '../mkt/mkt.service';
import { OfficeService } from '../office/office.service';
import { PrismaService } from '../prisma/prisma.service';
import { SalesService } from '../sales/sales.service';

const YMD = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .describe('YYYY-MM-DD (한국 시간)');
const YM = z
  .string()
  .regex(/^\d{4}-\d{2}$/)
  .describe('YYYY-MM');

/** 도구 결과가 너무 길면 AI 대화가 끊긴다. 이보다 길면 잘라서 알린다 */
const MAX_CHARS = 60_000;

const INSTRUCTIONS = `안성깍두기(쭈꾸미 전문점 프랜차이즈) 본사 데이터에 연결된 도구예요.
- 금액 단위는 원, 날짜는 한국 시간(KST)이에요. 매출은 POS 에서 모은 매장별 일매출이에요.
- 매장 이름이 필요하면 stores_list 로 storeId 를 이름으로 바꿔 답하세요.
- 브리핑을 부탁받으면 briefing_data 로 숫자를 보고 요약한 뒤, 본사 화면에 남기라고 하면 note_save 로 저장하세요.
- AI 본사 업무 지시는 office_work 로 가져와 office_report 로 처리 중 · 결과를 남기세요. 코멘트 작업은 office_answer 로 답하세요.
- 게시 · 답글 · 문자처럼 바깥으로 나가는 일은 이 도구로 하지 않아요. 필요하면 결과에 제안으로 적어 본사가 승인함에서 처리하게 하세요.`;

/**
 * MCP 도구. 요청마다 로그인한 본사 계정으로 서버를 새로 만든다(상태 없음).
 * 각 도구는 그 계정의 메뉴 권한(READ · WRITE)을 콘솔과 똑같이 따른다.
 */
@Injectable()
export class McpTools {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
    private readonly dash: DashboardService,
    private readonly mkt: MktService,
    private readonly approvals: ApprovalsService,
    private readonly office: OfficeService,
  ) {}

  build(user: AuthUser, worker: string) {
    const server = new McpServer(
      { name: 'anseong-kkakdugi', title: '안성깍두기 본사', version: '1.0.0' },
      { instructions: INSTRUCTIONS },
    );

    const can = (menu: HqMenuKey, level: Access = 'READ') =>
      ACCESS_RANK[user.access[menu] ?? 'NONE'] >= ACCESS_RANK[level];
    /** 권한을 확인하고 결과를 JSON 글로 돌려준다 */
    const run =
      <A>(menu: HqMenuKey, level: Access, fn: (a: A) => Promise<unknown>) =>
      async (a: A): Promise<CallToolResult> => {
        if (!can(menu, level)) {
          return fail(
            `${user.name} 계정에는 '${HQ_MENUS[menu].label}' 메뉴 ${level === 'WRITE' ? '수정' : '보기'} 권한이 없어요.`,
          );
        }
        try {
          return ok(await fn(a));
        } catch (e) {
          return fail((e as Error).message);
        }
      };
    const ro = { readOnlyHint: true, openWorldHint: false } as const;

    server.registerTool(
      'stores_list',
      {
        title: '매장 목록',
        description:
          '매장 id · 이름 · 유형(DIRECT 직영 / FRANCHISE 가맹 / PARTNER 거래처) · 상태 · 주소. 다른 도구 결과의 storeId 를 이름으로 바꿀 때 쓰세요.',
        inputSchema: {
          includeClosed: z
            .boolean()
            .optional()
            .describe('폐업 · 거래처도 포함 (기본 false)'),
        },
        annotations: ro,
      },
      run('dash', 'READ', async (a: { includeClosed?: boolean }) =>
        this.prisma.store.findMany({
          where: a.includeClosed
            ? {}
            : { status: { not: 'CLOSED' }, type: { not: 'PARTNER' } },
          select: {
            id: true,
            code: true,
            name: true,
            type: true,
            status: true,
            address: true,
          },
          orderBy: { code: 'asc' },
        }),
      ),
    );

    server.registerTool(
      'dashboard_summary',
      {
        title: '대시보드 요약',
        description:
          '오늘 기준 매장 수, 최근 매출일 매장별 매출, 이번 달 누적 매출, 오늘 발주 수, 승인 대기 수와 리뷰 감성 · SNS 숫자 · 메뉴 TOP 5 · 오늘 실시간 · 챙길 일.',
        inputSchema: {},
        annotations: ro,
      },
      run('dash', 'READ', async () => ({
        summary: await this.dash.summary(),
        insights: await this.dash.insights(),
      })),
    );

    server.registerTool(
      'briefing_data',
      {
        title: '브리핑 재료',
        description:
          '아침 브리핑 · 월간 리포트를 쓰는 데 필요한 숫자를 한 번에: 대시보드 요약, 이번 달 · 지난달 매장별 일매출, 답글 안 단 리뷰 수, 승인 대기. 이걸로 요약을 쓰고 note_save 로 남기세요.',
        inputSchema: {
          month: YM.optional().describe('기준 달 YYYY-MM (기본 이번 달)'),
        },
        annotations: ro,
      },
      run('brief', 'READ', async (a: { month?: string }) => {
        const ym = a.month ?? kstDate().slice(0, 7);
        const prev = prevMonth(ym);
        const [summary, insights, thisMonth, lastMonth, pending] =
          await Promise.all([
            this.dash.summary(),
            this.dash.insights(),
            can('sales') ? this.sales.daily(ym) : null,
            can('sales') ? this.sales.daily(prev) : null,
            this.prisma.approval.count({ where: { status: 'PENDING' } }),
          ]);
        return {
          today: kstDate(),
          summary,
          insights,
          sales: can('sales')
            ? { [ym]: thisMonth, [prev]: lastMonth }
            : '매출 보기 권한이 없어 뺐어요',
          pendingApprovals: pending,
        };
      }),
    );

    server.registerTool(
      'sales_daily',
      {
        title: '월 일매출',
        description: '한 달의 매장별 · 날짜별 일매출과 합계.',
        inputSchema: { month: YM },
        annotations: ro,
      },
      run('sales', 'READ', (a: { month: string }) => this.sales.daily(a.month)),
    );

    server.registerTool(
      'sales_monthly',
      {
        title: '연간 월매출',
        description:
          '한 해의 매장별 월매출 (전년 비교용으로 두 해를 각각 불러도 돼요).',
        inputSchema: { year: z.number().int().min(2020).max(2100) },
        annotations: ro,
      },
      run('sales', 'READ', (a: { year: number }) => this.sales.monthly(a.year)),
    );

    server.registerTool(
      'sales_days',
      {
        title: '기간 일매출 상세',
        description:
          '기간의 일매출 원본: 홀 · 배달 · 포장 · 점심, 주문 수, 손님 수, 출처. 최대 400일이지만 길면 결과가 잘려요. 92일 이내로 부르세요.',
        inputSchema: { from: YMD, to: YMD },
        annotations: ro,
      },
      run('sales', 'READ', (a: { from: string; to: string }) =>
        this.sales.days(a.from, a.to),
      ),
    );

    server.registerTool(
      'sales_hourly',
      {
        title: '시간대별 매출',
        description: '기간의 매장별 시간대 매출 (POS 수집분).',
        inputSchema: { from: YMD, to: YMD },
        annotations: ro,
      },
      run('sales', 'READ', (a: { from: string; to: string }) =>
        this.sales.hourly(a.from, a.to),
      ),
    );

    server.registerTool(
      'sales_menu',
      {
        title: '메뉴 판매',
        description: '월별 · 매장별 메뉴 판매 수량과 금액.',
        inputSchema: { from: YM, to: YM },
        annotations: ro,
      },
      run('sales', 'READ', (a: { from: string; to: string }) =>
        this.sales.menu(a.from, a.to),
      ),
    );

    server.registerTool(
      'sales_live',
      {
        title: '오늘 실시간 매출',
        description: '오늘 매장별 실시간 매출 (POS 에서 20분마다 모은 것).',
        inputSchema: {},
        annotations: ro,
      },
      run('sales', 'READ', () => this.sales.live()),
    );

    server.registerTool(
      'reviews_inbox',
      {
        title: '리뷰 · 댓글',
        description:
          '네이버 플레이스 리뷰와 인스타 · 스레드 댓글. 답글 상태로 거를 수 있어요.',
        inputSchema: {
          channel: z
            .enum(['all', 'nv', 'ig', 'th'])
            .optional()
            .describe('nv 네이버 리뷰 · ig 인스타 댓글 · th 스레드 댓글'),
          filter: z
            .enum(['todo', 'ok', 'done', 'all'])
            .optional()
            .describe('todo 답글 필요(기본) · ok 승인됨 · done 게시됨 · all'),
          sentiment: z.enum(['pos', 'neg', 'neu']).optional(),
          storeId: z.string().optional(),
          limit: z.number().int().min(1).max(300).optional(),
        },
        annotations: ro,
      },
      run(
        'mkt',
        'READ',
        (a: {
          channel?: string;
          filter?: string;
          sentiment?: string;
          storeId?: string;
          limit?: number;
        }) =>
          this.mkt.inbox({
            ch: a.channel,
            f: a.filter,
            sent: a.sentiment,
            storeId: a.storeId,
            limit: a.limit ?? 50,
          }),
      ),
    );

    server.registerTool(
      'marketing_summary',
      {
        title: '마케팅 요약',
        description:
          '매장별 네이버 리뷰 수 · 평점 · 답글률, 인스타 · 스레드 댓글, 팔로워 등 마케팅 화면 요약.',
        inputSchema: {},
        annotations: ro,
      },
      run('mkt', 'READ', () => this.mkt.summary()),
    );

    server.registerTool(
      'approvals_list',
      {
        title: '승인함',
        description:
          '승인함 목록 (게시 · 답글 · 발주 입력 등 바깥으로 나가기 전 확인할 것).',
        inputSchema: {
          status: z
            .enum([
              'PENDING',
              'APPROVED',
              'REJECTED',
              'EXPIRED',
              'EXECUTED',
              'FAILED',
            ])
            .optional()
            .describe('기본 전체'),
        },
        annotations: ro,
      },
      run('approvals', 'READ', (a: { status?: string }) =>
        this.approvals.list(a.status as never),
      ),
    );

    server.registerTool(
      'office_feed',
      {
        title: 'AI 본사 오늘 현황',
        description:
          '오늘의 루틴 실행 · 맥미니 작업 · 승인 · 업무 지시와 코멘트 (AI 본사 화면과 같은 내용).',
        inputSchema: {},
        annotations: ro,
      },
      run('routines', 'READ', () => this.office.feed()),
    );

    server.registerTool(
      'office_work',
      {
        title: '처리할 업무 지시',
        description:
          '본사가 AI 본사 화면에 남긴 업무 지시(QUEUED · RUNNING)와 처리해 달라는 코멘트. 첨부가 있으면 files[].url(7일 유효)로 내려받아 보세요. 하나씩 office_report · office_answer 로 처리하세요.',
        inputSchema: {},
        annotations: ro,
      },
      run('routines', 'READ', () => this.office.work()),
    );

    server.registerTool(
      'office_report',
      {
        title: '업무 지시 처리 기록',
        description:
          '업무 지시 상태를 바꾸고 결과를 남겨요. 시작할 때 RUNNING, 끝나면 결과와 함께 DONE. 본사 확인이 필요하면 REVIEW.',
        inputSchema: {
          id: z.string().describe('office_work 의 orders[].id'),
          status: z.enum(['RUNNING', 'REVIEW', 'DONE']),
          result: z
            .string()
            .max(8000)
            .optional()
            .describe('본사가 화면에서 읽을 결과 (한국어, 짧게)'),
        },
        annotations: { readOnlyHint: false, openWorldHint: false },
      },
      run(
        'routines',
        'WRITE',
        (a: {
          id: string;
          status: 'RUNNING' | 'REVIEW' | 'DONE';
          result?: string;
        }) => this.office.report(a.id, worker, a),
      ),
    );

    server.registerTool(
      'office_answer',
      {
        title: '코멘트에 답하기',
        description: '처리해 달라는 코멘트에 답을 남기고 처리 완료로 표시해요.',
        inputSchema: {
          commentId: z.string().describe('office_work 의 comments[].id'),
          text: z.string().min(1).max(4000),
        },
        annotations: { readOnlyHint: false, openWorldHint: false },
      },
      run('routines', 'READ', (a: { commentId: string; text: string }) =>
        this.office.answer(a.commentId, worker, a.text),
      ),
    );

    server.registerTool(
      'note_save',
      {
        title: '요약 남기기',
        description:
          'AI 가 쓴 브리핑 · 리포트 요약을 본사 화면(오늘의 브리핑)에 남겨요. 같은 날 · 같은 종류를 다시 남기면 최신 것이 보여요.',
        inputSchema: {
          kind: z
            .enum(['brief.day', 'brief.month', 'report'])
            .describe(
              'brief.day 오늘 브리핑 · brief.month 월 브리핑 · report 그 밖의 리포트',
            ),
          date: YMD.optional().describe(
            '기준 날짜 (기본 오늘, 월 브리핑은 그 달 1일)',
          ),
          title: z.string().max(100).optional(),
          body: z
            .string()
            .min(1)
            .max(20000)
            .describe(
              '마크다운 없이 문장으로. "매출: …" 처럼 머리말을 달면 화면이 카드로 나눠요',
            ),
        },
        annotations: { readOnlyHint: false, openWorldHint: false },
      },
      run(
        'brief',
        'READ',
        async (a: {
          kind: string;
          date?: string;
          title?: string;
          body: string;
        }) => {
          const n = await this.prisma.aiNote.create({
            data: {
              kind: a.kind,
              date: a.date ?? kstDate(),
              title: a.title ?? null,
              body: a.body,
              by: worker,
              userId: user.id,
            },
          });
          return { ok: true, id: n.id };
        },
      ),
    );

    server.registerTool(
      'notes_list',
      {
        title: '남긴 요약 보기',
        description: '지금까지 남긴 브리핑 · 리포트 요약 (최근 순).',
        inputSchema: {
          kind: z.enum(['brief.day', 'brief.month', 'report']).optional(),
          limit: z.number().int().min(1).max(50).optional(),
        },
        annotations: ro,
      },
      run('brief', 'READ', (a: { kind?: string; limit?: number }) =>
        this.prisma.aiNote.findMany({
          where: a.kind ? { kind: a.kind } : {},
          orderBy: { createdAt: 'desc' },
          take: a.limit ?? 10,
        }),
      ),
    );

    return server;
  }
}

function ok(v: unknown): CallToolResult {
  let text = JSON.stringify(v);
  if (text.length > MAX_CHARS) {
    text =
      text.slice(0, MAX_CHARS) +
      `\n…(결과가 길어 ${MAX_CHARS.toLocaleString()}자에서 잘랐어요. 기간을 줄여 다시 부르세요)`;
  }
  return { content: [{ type: 'text', text }] };
}

function fail(message: string): CallToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

function prevMonth(ym: string) {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}
