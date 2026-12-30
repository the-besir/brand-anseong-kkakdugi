import { Injectable } from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import type { Access } from '@prisma/client';
import {
  HQ_MENUS,
  isOperatorMenu,
  type ChatAction,
  type HqMenuKey,
} from '@the-besir/shared';
import type { AuthUser } from '../auth/auth.types';
import { ACCESS_RANK } from '../auth/load-user';
import { ApprovalsService } from '../approvals/approvals.service';
import { CalendarService } from '../calendar/calendar.service';
import { kstDate } from '../common/kst';
import { DashboardService } from '../dashboard/dashboard.service';
import { NewsService } from '../dashboard/news.service';
import { MktService } from '../mkt/mkt.service';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { SalesService } from '../sales/sales.service';
import { clip, prevMonth, screenHref } from './chat-rules';

type Json = Record<string, unknown>;

/** 대화 한 번 동안 도구가 남기는 것: 승인 대기 일, 화면 링크 */
export interface ChatTurnState {
  action: ChatAction | null;
  link: string | null;
}

interface ToolDef {
  menu: HqMenuKey;
  level: Access;
  spec: Omit<Anthropic.Beta.BetaTool, 'type'>;
  run: (a: Json, st: ChatTurnState) => unknown;
}

const YMD = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}-\\d{2}$',
  description: 'YYYY-MM-DD (한국 시간)',
};
const YM = {
  type: 'string',
  pattern: '^\\d{4}-\\d{2}$',
  description: 'YYYY-MM',
};

const obj = (properties: Json, required: string[] = []) => ({
  type: 'object' as const,
  properties,
  required,
  additionalProperties: false,
});

/**
 * AI 비서 도구. 기존 본사앱 AI 비서가 앱 데이터로 답하던 것(answer · briefing),
 * 승인 후 실행하던 것(order · calendar), 화면 열기(navigate)를 서버 도구로 옮겼다.
 * 각 도구는 그 계정의 메뉴 권한을 콘솔과 똑같이 따른다. 권한 없는 도구는 아예 주지 않는다.
 */
@Injectable()
export class ChatTools {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
    private readonly dash: DashboardService,
    private readonly news: NewsService,
    private readonly mkt: MktService,
    private readonly approvals: ApprovalsService,
    private readonly orders: OrdersService,
    private readonly cal: CalendarService,
  ) {}

  /** 이 계정이 쓸 수 있는 도구 정의(순서 고정: 프롬프트 캐시) */
  specs(user: AuthUser): Anthropic.Beta.BetaToolUnion[] {
    return this.defs()
      .filter((d) => can(user, d.menu, d.level))
      .map((d) => ({ type: 'custom' as const, ...d.spec }));
  }

  /** 도구 하나 실행. 결과는 Claude 에게 돌려줄 글 */
  async call(
    user: AuthUser,
    name: string,
    input: unknown,
    st: ChatTurnState,
  ): Promise<{ text: string; error: boolean }> {
    const d = this.defs().find((x) => x.spec.name === name);
    if (!d) return { text: `없는 도구예요: ${name}`, error: true };
    if (!can(user, d.menu, d.level))
      return {
        text: `${user.name} 계정에는 '${HQ_MENUS[d.menu].label}' 메뉴 ${d.level === 'WRITE' ? '수정' : '보기'} 권한이 없어요.`,
        error: true,
      };
    try {
      const v = await d.run((input ?? {}) as Json, st);
      return { text: clip(JSON.stringify(v ?? null)), error: false };
    } catch (e) {
      return { text: (e as Error).message, error: true };
    }
  }

  private defs(): ToolDef[] {
    return [
      {
        menu: 'dash',
        level: 'READ',
        spec: {
          name: 'dashboard_summary',
          description:
            '오늘 기준 매장 수, 최근 매출일 매장별 매출, 이번 달 누적 매출, 오늘 발주 수, 승인 대기 수, 리뷰 감성 · SNS 숫자 · 메뉴 TOP 5 · 오늘 실시간 · 챙길 일.',
          input_schema: obj({}),
        },
        run: async () => ({
          summary: await this.dash.summary(),
          insights: await this.dash.insights(),
        }),
      },
      {
        menu: 'brief',
        level: 'READ',
        spec: {
          name: 'briefing_data',
          description:
            '브리핑(오늘 · 이번 달 · 저번 달)을 할 때 쓰는 숫자를 한 번에: 대시보드 요약, 그 달과 전달의 매장별 일매출, 승인 대기 수.',
          input_schema: obj({
            month: { ...YM, description: '기준 달 YYYY-MM (기본 이번 달)' },
          }),
        },
        run: async (a) => {
          const ym = (a.month as string) || kstDate().slice(0, 7);
          const prev = prevMonth(ym);
          const [summary, insights, thisMonth, lastMonth, pending] =
            await Promise.all([
              this.dash.summary(),
              this.dash.insights(),
              this.sales.daily(ym),
              this.sales.daily(prev),
              this.prisma.approval.count({ where: { status: 'PENDING' } }),
            ]);
          return {
            summary,
            insights,
            sales: { [ym]: thisMonth, [prev]: lastMonth },
            pendingApprovals: pending,
          };
        },
      },
      {
        menu: 'brief',
        level: 'READ',
        spec: {
          name: 'news',
          description:
            '네이버 뉴스에서 모은 최근 7일 쭈꾸미 · 외식 프랜차이즈 뉴스 (브리핑 화면과 같은 것). 업계 뉴스를 물으면 먼저 이것을 보세요.',
          input_schema: obj({}),
        },
        run: () => this.news.news(),
      },
      {
        menu: 'sales',
        level: 'READ',
        spec: {
          name: 'sales_daily',
          description: '한 달의 매장별 · 날짜별 일매출과 합계 (원).',
          input_schema: obj({ month: YM }, ['month']),
        },
        run: (a) => this.sales.daily(a.month as string),
      },
      {
        menu: 'sales',
        level: 'READ',
        spec: {
          name: 'sales_monthly',
          description:
            '한 해의 매장별 월매출 (원). 전년 비교는 두 해를 각각 부르세요.',
          input_schema: obj(
            { year: { type: 'integer', minimum: 2020, maximum: 2100 } },
            ['year'],
          ),
        },
        run: (a) => this.sales.monthly(Number(a.year)),
      },
      {
        menu: 'sales',
        level: 'READ',
        spec: {
          name: 'sales_days',
          description:
            '기간 일매출 원본: 홀 · 배달 · 포장 · 점심, 주문 수, 손님 수. 92일 이내로 부르세요.',
          input_schema: obj({ from: YMD, to: YMD }, ['from', 'to']),
        },
        run: (a) => this.sales.days(a.from as string, a.to as string),
      },
      {
        menu: 'sales',
        level: 'READ',
        spec: {
          name: 'sales_hourly',
          description: '기간의 매장별 시간대 매출 (POS 수집분).',
          input_schema: obj({ from: YMD, to: YMD }, ['from', 'to']),
        },
        run: (a) => this.sales.hourly(a.from as string, a.to as string),
      },
      {
        menu: 'sales',
        level: 'READ',
        spec: {
          name: 'sales_menu',
          description: '월별 · 매장별 메뉴 판매 수량과 금액.',
          input_schema: obj({ from: YM, to: YM }, ['from', 'to']),
        },
        run: (a) => this.sales.menu(a.from as string, a.to as string),
      },
      {
        menu: 'sales',
        level: 'READ',
        spec: {
          name: 'sales_live',
          description:
            '오늘 매장별 실시간 매출 (POS 에서 20분마다 모은 것, 결제 완료분과 주문 중 테이블).',
          input_schema: obj({}),
        },
        run: () => this.sales.live(),
      },
      {
        menu: 'logi',
        level: 'READ',
        spec: {
          name: 'orders_list',
          description:
            '물류 발주 목록과 오늘 마감 상태(cutoff). 기본은 오늘 하루. "발주 안 한 매장"은 매장 목록과 비교하세요.',
          input_schema: obj({
            from: { ...YMD, description: '시작일 (기본 오늘)' },
            to: { ...YMD, description: '끝일 (기본 오늘)' },
            storeId: { type: 'string' },
          }),
        },
        run: async (a) => {
          const today = kstDate();
          const r = await this.orders.list({
            from: (a.from as string) || today,
            to: (a.to as string) || today,
            storeId: (a.storeId as string) || undefined,
          });
          return {
            cutoff: r.cutoff,
            orders: r.orders.map((o) => ({
              no: o.no,
              date: o.orderDate,
              storeId: o.storeId,
              store: o.storeName,
              status: o.status,
              total: o.total,
              by: o.by,
              items: o.items.map((i) => `${i.name} ${i.qty}`).join(', '),
            })),
          };
        },
      },
      {
        menu: 'logi',
        level: 'READ',
        spec: {
          name: 'products_list',
          description:
            '물류 품목 (id · 이름 · 단위 · 공급가). 발주를 만들 때 품목 id 를 여기서 찾으세요.',
          input_schema: obj({}),
        },
        run: async () =>
          (await this.orders.listProducts())
            .filter((p) => p.active)
            .map((p) => ({
              id: p.id,
              name: p.name,
              unit: p.unit,
              group: p.group,
              price: p.price,
            })),
      },
      {
        menu: 'mkt',
        level: 'READ',
        spec: {
          name: 'reviews_inbox',
          description:
            '네이버 플레이스 리뷰와 인스타 · 스레드 댓글. 답글 상태 · 감성 · 매장으로 거를 수 있어요.',
          input_schema: obj({
            channel: {
              type: 'string',
              enum: ['all', 'nv', 'ig', 'th'],
              description: 'nv 네이버 리뷰 · ig 인스타 댓글 · th 스레드 댓글',
            },
            filter: {
              type: 'string',
              enum: ['todo', 'ok', 'done', 'all'],
              description:
                'todo 답글 필요(기본) · ok 승인됨 · done 게시됨 · all',
            },
            sentiment: { type: 'string', enum: ['pos', 'neg', 'neu'] },
            storeId: { type: 'string' },
            limit: { type: 'integer', minimum: 1, maximum: 200 },
          }),
        },
        run: (a) =>
          this.mkt.inbox({
            ch: a.channel as string | undefined,
            f: a.filter as string | undefined,
            sent: a.sentiment as string | undefined,
            storeId: a.storeId as string | undefined,
            limit: (a.limit as number | undefined) ?? 50,
          }),
      },
      {
        menu: 'mkt',
        level: 'READ',
        spec: {
          name: 'marketing_summary',
          description:
            '매장별 네이버 리뷰 수 · 평점 · 답글률, 인스타 · 스레드 댓글, 팔로워 등 마케팅 화면 요약.',
          input_schema: obj({}),
        },
        run: () => this.mkt.summary(),
      },
      {
        menu: 'approvals',
        level: 'READ',
        spec: {
          name: 'approvals_list',
          description:
            '승인함 (게시 · 답글 · 발주 입력 · 문자처럼 바깥으로 나가기 전에 확인할 것).',
          input_schema: obj({
            status: {
              type: 'string',
              enum: [
                'PENDING',
                'APPROVED',
                'REJECTED',
                'EXPIRED',
                'EXECUTED',
                'FAILED',
              ],
            },
          }),
        },
        run: (a) => this.approvals.list(a.status as never),
      },
      {
        menu: 'cal',
        level: 'READ',
        spec: {
          name: 'calendar_events',
          description: '본사 캘린더 일정 (구글 캘린더 연동분 포함).',
          input_schema: obj({ from: YMD, to: YMD }, ['from', 'to']),
        },
        run: (a) => this.cal.list(a.from as string, a.to as string),
      },
      // ── 바꾸는 일: 바로 하지 않고 승인 대기에 올린다. 본사가 '실행'을 눌러야 한다
      {
        menu: 'logi',
        level: 'WRITE',
        spec: {
          name: 'propose_order',
          description:
            '본사 대리 발주를 승인 대기에 올려요(바로 넣지 않음). 품목 id 는 products_list, 매장 id 는 시스템 안내의 매장 목록에서. 매장이나 품목이 분명하지 않으면 올리지 말고 되물으세요.',
          input_schema: obj(
            {
              storeId: { type: 'string' },
              items: {
                type: 'array',
                minItems: 1,
                items: obj(
                  {
                    productId: { type: 'string' },
                    qty: { type: 'integer', minimum: 1, maximum: 999 },
                  },
                  ['productId', 'qty'],
                ),
              },
              memo: { type: 'string' },
            },
            ['storeId', 'items'],
          ),
        },
        run: async (a, st) => {
          const store = await this.prisma.store.findUnique({
            where: { id: String(a.storeId) },
          });
          if (!store || store.status === 'CLOSED')
            throw new Error(
              '발주할 수 없는 매장이에요. 매장 id 를 확인하세요.',
            );
          const lines = (a.items as { productId: string; qty: number }[]) ?? [];
          const products = await this.prisma.product.findMany({
            where: { id: { in: lines.map((l) => l.productId) }, active: true },
          });
          const name = new Map(products.map((p) => [p.id, p.name]));
          const bad = lines.filter((l) => !name.has(l.productId));
          if (bad.length)
            throw new Error(
              `없거나 판매 중지된 품목 id: ${bad.map((b) => b.productId).join(', ')}`,
            );
          const items = lines.map((l) => ({
            productId: l.productId,
            name: name.get(l.productId)!,
            qty: l.qty,
          }));
          st.action = {
            kind: 'order',
            title: `${store.name} 발주 (본사 대리)`,
            storeId: store.id,
            storeName: store.name,
            items,
            memo: (a.memo as string) || undefined,
          };
          return {
            ok: true,
            note: '승인 대기에 올렸어요. 본사가 실행을 누르면 발주가 들어가요. 무엇을 발주할지 한두 줄로 확인을 구하세요.',
          };
        },
      },
      {
        menu: 'cal',
        level: 'WRITE',
        spec: {
          name: 'propose_calendar',
          description:
            '본사 캘린더 일정 등록을 승인 대기에 올려요(바로 넣지 않음). 시각이 없으면 종일 일정.',
          input_schema: obj(
            {
              title: { type: 'string' },
              start: {
                type: 'string',
                description:
                  'YYYY-MM-DD(종일) 또는 YYYY-MM-DDTHH:mm (한국 시간)',
              },
              end: {
                type: 'string',
                description: 'start 와 같은 형식 (없으면 1시간)',
              },
              location: { type: 'string' },
            },
            ['title', 'start'],
          ),
        },
        run: (a, st) => {
          const start = String(a.start);
          if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(start))
            throw new Error(
              'start 는 YYYY-MM-DD 또는 YYYY-MM-DDTHH:mm 로 주세요.',
            );
          st.action = {
            kind: 'calendar',
            title: String(a.title).slice(0, 200),
            start,
            end: (a.end as string) || undefined,
            allDay: start.length === 10,
            location: (a.location as string) || undefined,
          };
          return {
            ok: true,
            note: '승인 대기에 올렸어요. 본사가 실행을 누르면 캘린더에 들어가요. 제목 · 날짜 · 시각을 한 줄로 확인을 구하세요.',
          };
        },
      },
      {
        menu: 'dash',
        level: 'READ',
        spec: {
          name: 'open_screen',
          description:
            '대답 아래에 본사 화면 열기 버튼을 달아요. "~ 화면 열어줘", "~ 보여줘" 처럼 화면을 원할 때.',
          input_schema: obj(
            {
              menu: {
                type: 'string',
                enum: Object.keys(HQ_MENUS).filter(
                  (k) => k !== 'ai' && !isOperatorMenu(k),
                ),
              },
              tab: {
                type: 'string',
                description:
                  '하위 탭 (예: sales 의 daily · monthly · rank · menu, mkt 의 naver · insta)',
              },
            },
            ['menu'],
          ),
        },
        run: (a, st) => {
          st.link = screenHref(String(a.menu), a.tab as string | undefined);
          return { ok: true, link: st.link };
        },
      },
    ];
  }
}

function can(user: AuthUser, menu: HqMenuKey, level: Access) {
  return ACCESS_RANK[user.access[menu] ?? 'NONE'] >= ACCESS_RANK[level];
}
