import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type Anthropic from '@anthropic-ai/sdk';
import type { AiChat, Prisma } from '@prisma/client';
import type {
  ChatAction,
  ChatItem,
  ChatSource,
  ChatStatus,
} from '@the-besir/shared';
import { ClaudeClient } from '../ai/claude.client';
import {
  aiViaLocal,
  LOCAL_NOTE,
  LocalAiService,
  type LocalToolSpec,
} from '../ai/local-ai.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { ACCESS_RANK, loadAuthUser } from '../auth/load-user';
import { CalendarService } from '../calendar/calendar.service';
import { kstDateTime } from '../calendar/cal-time';
import { kstDate } from '../common/kst';
import { StorageService } from '../files/storage.service';
import { filesOf } from '../office/office-rules';
import { OrdersService } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { collectSources, isStale, pickHistory } from './chat-rules';
import { ChatTools, type ChatTurnState } from './chat.tools';

/** 화면에 보이는 대화 수 (기존 앱도 40개) */
const LIST = 40;
/** 도구를 이만큼 넘게 부르면 멈춘다 */
const MAX_ROUNDS = 12;

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

/** 바뀌지 않는 지시(프롬프트 캐시). 날짜 · 매장처럼 바뀌는 것은 뒤 블록에 */
const SYSTEM = `너는 안성깍두기(주식회사 푸름에프엔비, 쭈꾸미 프랜차이즈 본사)의 AI 비서 '깍두기'다. 본사 사람이 대충 말한 한 줄을 알아듣고 본사 데이터로 바로 답한다.

답하는 법
- 한국어 존댓말로 짧고 정확하게. 첫 줄에 핵심 답(숫자 · 결론)을 쓰고, 필요하면 아래에 근거를 몇 줄 덧붙인다.
- 말풍선에 그대로 보이므로 마크다운(#, **, 표 기호)을 쓰지 않는다. 목록은 "- " 로 시작하는 줄로, 표가 필요하면 줄마다 "매장 금액 (비교)" 처럼 쓴다.
- 숫자는 도구 결과에 있는 것만 쓴다. 없으면 "자료 없음" 이라고 하고 지어내지 않는다. 기간과 기준(예: 12월 1~16일, POS 연동 매장)을 함께 말한다.
- 금액은 읽기 쉽게: 1,644만 원, 1억 2,300만 원. 퍼센트는 소수 첫째 자리까지.
- 오늘 매출은 sales_live(실시간 POS)로, 어제까지는 sales_daily 로 본다. 이번 달은 아직 마감 전이니 "누적"이라고 말한다.
- "그럼 오창점은?", "작년이랑 비교해줘" 처럼 짧게 이어 말하면 앞 대화의 주제 · 기간을 이어받는다.
- "브리핑 해줘" 는 briefing_data 로 매출(어제 · 이번 달 누적 · 전월 같은 기간 대비) · 떨어진 매장 · 오늘 발주 · 리뷰 · 승인 대기 · 챙길 일을 5~8줄로. "저번 달 브리핑"은 month 를 지난달로.
- 업계 뉴스는 news 도구를 먼저, 그 밖의 바깥 정보(날씨, 일반 상식, 최신 소식)는 web_search 로 찾고 출처가 있는 것만 말한다.

바꾸는 일
- 발주 · 캘린더 일정은 propose_order · propose_calendar 로 승인 대기에 올리고, 무엇을 할지 한두 줄로 확인을 구한다("본점에 쭈꾸미 5통 발주할까요?"). 실제 실행은 사람이 '실행' 버튼을 눌러야 된다. 한 번에 하나만 올린다.
- 매장 · 품목 · 날짜가 분명하지 않으면 올리지 말고 한 줄로 되묻는다.
- 메일 발송 · SNS 게시 · 리뷰 답글 게시 · 계약서 · 문자처럼 바깥으로 나가는 일은 여기서 하지 않는다. 할 수 없다고 짧게 말하고 그 일을 하는 화면을 open_screen 으로 붙인다.
- 화면을 원하면("일매출 화면 열어줘") open_screen 으로 버튼을 달고 한 줄로 답한다.
- 권한이 없다는 도구 결과가 오면 그 메뉴 권한이 없다고 그대로 알린다.`;

/** AI 본사 업무 지시: 시킨 일을 끝까지 해 결과를 남긴다 */
const OFFICE = `너는 안성깍두기(쭈꾸미 프랜차이즈 본사)의 'AI 본사' 직원이다. 본사 사람이 남긴 업무 지시를 받아 끝까지 처리하고 결과 보고를 쓴다.

- 본사 데이터는 도구로 읽고, 바깥 정보는 web_search 로 찾는다. 숫자는 도구 · 검색 결과에 있는 것만 쓴다.
- 결과 보고는 한국어 존댓말. 첫 줄에 결론, 아래에 근거 · 표 · 다음 할 일을 짧게. 마크다운 목록은 써도 된다.
- 발주 · 게시 · 답글 · 메일처럼 바깥에 쓰는 일은 하지 않는다. 필요하면 '제안'으로 적고 사람이 그 화면에서 하게 한다.
- 지시가 모호하면 가장 그럴듯한 뜻으로 처리하고, 무엇을 가정했는지 첫 줄 아래에 적는다.`;

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeClient,
    private readonly tools: ChatTools,
    private readonly orders: OrdersService,
    private readonly cal: CalendarService,
    private readonly audit: AuditService,
    private readonly local: LocalAiService,
    private readonly storage: StorageService,
  ) {
    local.register('ai.chat', {
      build: (p) => this.buildLocal(String(p.chatId)),
      tool: (p, name, input) => this.toolLocal(String(p.chatId), name, input),
      finish: (p, out) => this.finishLocal(String(p.chatId), out.text),
      failed: (p, err) => this.failLocal(String(p.chatId), err),
      usage: (p) => ({
        task: 'chat',
        refType: 'AiChat',
        refId: String(p.chatId),
        userId: typeof p.userId === 'string' ? p.userId : undefined,
      }),
    });
    // 업무 지시(taskId) · 카드에 남긴 '작업' 코멘트(commentId) 둘 다 이 일로 처리한다
    local.register('ai.office', {
      build: (p) =>
        p.commentId
          ? this.buildOfficeComment(p.commentId as string)
          : this.buildOffice(String(p.taskId)),
      tool: (p, name, input) => this.toolOffice(p, name, input),
      file: (_p, f) => this.storage.download(f.key, this.storage.privateBucket),
      finish: (p, out) =>
        p.commentId
          ? this.finishOfficeComment(p.commentId as string, out.text)
          : this.finishOffice(String(p.taskId), out.text),
      failed: (p, err) =>
        p.commentId
          ? this.failOfficeComment(p.commentId as string, err)
          : this.failOffice(String(p.taskId), err),
      usage: (p) =>
        p.commentId
          ? {
              task: 'office',
              refType: 'OfficeComment',
              refId: p.commentId as string,
              userId: typeof p.userId === 'string' ? p.userId : undefined,
            }
          : {
              task: 'office',
              refType: 'OfficeTask',
              refId: String(p.taskId),
              userId: typeof p.userId === 'string' ? p.userId : undefined,
            },
    });
  }

  async list(user: AuthUser): Promise<ChatItem[]> {
    const rows = await this.prisma.aiChat.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: LIST,
    });
    // 서버가 다시 켜져 끊긴 것은 실패로 정리한다
    const stale = rows.filter((r) => isStale(r.status, r.createdAt));
    if (stale.length) {
      await this.prisma.aiChat.updateMany({
        where: { id: { in: stale.map((r) => r.id) }, status: 'RUNNING' },
        data: {
          status: 'FAILED',
          answer: '답을 쓰다가 끊겼어요. 다시 보내 주세요.',
          doneAt: new Date(),
        },
      });
      for (const r of stale) {
        r.status = 'FAILED';
        r.answer = '답을 쓰다가 끊겼어요. 다시 보내 주세요.';
      }
    }
    return rows.reverse().map(view);
  }

  /** 말 보내기: 바로 '쓰는 중'으로 저장하고, 답은 뒤에서 쓴다(화면이 몇 초마다 다시 읽는다) */
  async send(user: AuthUser, text: string): Promise<ChatItem> {
    const t = text.trim();
    if (!t) throw new BadRequestException('물어볼 말을 적어 주세요.');
    const row = await this.prisma.aiChat.create({
      data: { userId: user.id, text: t.slice(0, 2000) },
    });
    if (aiViaLocal())
      // 맥미니 구독 AI 가 가져가 답한다 (화면은 그대로 몇 초마다 다시 읽는다)
      await this.local.enqueue('ai.chat', { chatId: row.id, userId: user.id });
    else
      void this.answer(user, row.id).catch((e: Error) =>
        this.logger.error(`AI 비서 답 실패 ${row.id}: ${e.message}`),
      );
    return view(row);
  }

  async remove(user: AuthUser, id: string) {
    const r = await this.mine(user, id);
    await this.prisma.aiChat.delete({ where: { id: r.id } });
    return { ok: true };
  }

  /** 승인 대기 일 실행 (기존 앱 runTask 의 order · calendar) */
  async run(user: AuthUser, id: string): Promise<ChatItem> {
    const r = await this.mine(user, id);
    if (r.status !== 'REVIEW' || !r.action)
      throw new BadRequestException('실행할 일이 없어요.');
    const a = r.action as unknown as ChatAction;
    const need = a.kind === 'order' ? 'logi' : 'cal';
    if (ACCESS_RANK[user.access[need] ?? 'NONE'] < ACCESS_RANK.WRITE)
      throw new ForbiddenException('이 일을 실행할 메뉴 권한이 없어요.');
    // 두 번 누르기 막기
    const lock = await this.prisma.aiChat.updateMany({
      where: { id: r.id, status: 'REVIEW' },
      data: { status: 'RUNNING' },
    });
    if (!lock.count) throw new BadRequestException('이미 실행 중이에요.');

    let answer: string;
    let link: string | null = r.link;
    try {
      if (a.kind === 'order') {
        const o = await this.orders.submit(user, a.storeId, {
          storeId: a.storeId,
          items: a.items.map((i) => ({ productId: i.productId, qty: i.qty })),
          memo: a.memo || 'AI 비서 발주',
        });
        answer =
          `${a.storeName} 발주를 넣었어요. ${o.no} · ${o.total.toLocaleString('ko-KR')}원\n` +
          a.items.map((i) => `- ${i.name} ${i.qty}`).join('\n');
        link = '/logi';
      } else {
        await this.cal.create(user, {
          title: a.title,
          allDay: a.allDay,
          start: a.start,
          end: a.end,
          location: a.location,
          description: `AI 비서에서 등록: ${r.text}`,
        });
        answer = `캘린더에 등록했어요: ${a.title} · ${a.start.replace('T', ' ')}`;
        link = '/cal';
      }
    } catch (e) {
      // 실행 실패면 다시 승인 대기로 돌려 고쳐서 다시 누를 수 있게 한다
      await this.prisma.aiChat.update({
        where: { id: r.id },
        data: { status: 'REVIEW' },
      });
      throw new BadRequestException((e as Error).message);
    }
    await this.audit.log({
      actor: user,
      action: `ai.chat.${a.kind}`,
      target: 'AiChat',
      targetId: r.id,
      diff: { title: a.title },
    });
    const saved = await this.prisma.aiChat.update({
      where: { id: r.id },
      data: { status: 'DONE', answer, link, doneAt: new Date() },
    });
    return view(saved);
  }

  // ───────── 답 쓰기

  private async answer(user: AuthUser, id: string) {
    const st: ChatTurnState = { action: null, link: null };
    let status: ChatStatus = 'DONE';
    let answer = '';
    let sources: ChatSource[] = [];
    try {
      const r = await this.converse(user, id, st);
      answer = r.text;
      sources = r.sources;
      if (st.action) status = 'REVIEW';
      if (!answer)
        answer = st.action
          ? `${st.action.title}, 진행할까요?`
          : '대답을 만들지 못했어요. 다시 말씀해 주세요.';
    } catch (e) {
      status = 'FAILED';
      answer = (e as Error).message;
    }
    await this.prisma.aiChat.update({
      where: { id },
      data: {
        status,
        answer,
        action: st.action ?? undefined,
        link: st.link,
        sources: sources.length
          ? (sources as unknown as Prisma.InputJsonValue)
          : undefined,
        doneAt: status === 'REVIEW' ? null : new Date(),
      },
    });
  }

  private async converse(user: AuthUser, id: string, st: ChatTurnState) {
    const recent = await this.prisma.aiChat.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const me = recent.find((r) => r.id === id);
    if (!me) throw new Error('대화를 찾지 못했어요.');
    const history = pickHistory(recent, id);

    const messages: Anthropic.Beta.BetaMessageParam[] = [];
    for (const h of history) {
      messages.push({ role: 'user', content: h.text });
      messages.push({ role: 'assistant', content: h.answer! });
    }
    messages.push({ role: 'user', content: me.text });

    const tools: Anthropic.Beta.BetaToolUnion[] = [
      ...this.tools.specs(user),
      {
        type: 'web_search_20260318',
        name: 'web_search',
        max_uses: 3,
        user_location: {
          type: 'approximate',
          country: 'KR',
          city: 'Seoul',
          timezone: 'Asia/Seoul',
        },
      },
    ];
    const system: Anthropic.Beta.BetaTextBlockParam[] = [
      { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: await this.context(user) },
    ];

    const blocks: unknown[] = [];
    const usage = { input: 0, output: 0, cache: 0 };
    let model: string | undefined;
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await this.claude.converse({
        max_tokens: 16000,
        output_config: { effort: 'medium' },
        system,
        tools,
        messages,
      });
      model = res.model;
      usage.input += res.usage.input_tokens;
      usage.output += res.usage.output_tokens;
      usage.cache += res.usage.cache_read_input_tokens ?? 0;
      blocks.push(...res.content);

      if (res.stop_reason === 'refusal') {
        await this.record(id, model, usage);
        throw new Error('이 요청에는 답할 수 없어요.');
      }
      if (res.stop_reason === 'pause_turn') {
        // 웹 검색이 길어져 잠시 멈춘 것: 그대로 이어 달라고 다시 보낸다
        messages.push({ role: 'assistant', content: res.content });
        continue;
      }
      if (res.stop_reason !== 'tool_use') {
        await this.record(id, model, usage);
        const text = res.content
          .flatMap((b) => (b.type === 'text' ? [b.text] : []))
          .join('')
          .trim();
        return { text, sources: collectSources(blocks) };
      }

      messages.push({ role: 'assistant', content: res.content });
      const calls = res.content.filter(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use',
      );
      const results = await Promise.all(
        calls.map(async (c) => {
          const r = await this.tools.call(user, c.name, c.input, st);
          return {
            type: 'tool_result' as const,
            tool_use_id: c.id,
            content: r.text,
            ...(r.error ? { is_error: true } : {}),
          };
        }),
      );
      messages.push({ role: 'user', content: results });
    }
    await this.record(id, model, usage);
    throw new Error(
      '찾아볼 것이 너무 많아 멈췄어요. 조금 좁혀서 다시 물어봐 주세요.',
    );
  }

  // ───────── 맥미니 구독 AI (AI_VIA=local)

  /** 대화 한 턴을 Claude Code 에 넘길 모양으로: 지시 + 앞 대화를 글로 + 이번 말 */
  private async buildLocal(chatId: string) {
    const me = await this.prisma.aiChat.findUnique({ where: { id: chatId } });
    // 끊겨 실패로 정리됐거나 지워졌으면 하지 않는다
    if (!me || me.status !== 'RUNNING' || isStale(me.status, me.createdAt))
      return null;
    const user = await loadAuthUser(this.prisma, me.userId);
    if (!user) {
      await this.failLocal(chatId, '계정을 쓸 수 없어요.');
      return null;
    }
    const recent = await this.prisma.aiChat.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const history = pickHistory(recent, chatId);
    const prompt = [
      ...(history.length
        ? [
            '앞 대화 (짧게 이어 말하면 이 주제 · 기간을 이어받는다):',
            ...history.map((h) => `사람: ${h.text}\n깍두기: ${h.answer}`),
            '',
            '이번 말:',
          ]
        : []),
      me.text,
    ].join('\n');
    return {
      system: `${SYSTEM}\n\n${await this.context(user)}${LOCAL_NOTE}`,
      prompt,
      tools: toolSpecs(this.tools.specs(user)),
      webSearch: true,
      effort: 'medium' as const,
    };
  }

  private async toolLocal(chatId: string, name: string, input: unknown) {
    const me = await this.prisma.aiChat.findUnique({ where: { id: chatId } });
    if (!me) return { text: '대화를 찾지 못했어요.', error: true };
    const user = await loadAuthUser(this.prisma, me.userId);
    if (!user) return { text: '계정을 쓸 수 없어요.', error: true };
    // 승인 대기 일 · 화면 링크는 대화 줄에 바로 남긴다 (도구 부름이 요청마다 따로 와서)
    const st: ChatTurnState = {
      action: (me.action as unknown as ChatAction | null) ?? null,
      link: me.link,
    };
    const before = JSON.stringify(st);
    const r = await this.tools.call(user, name, input, st);
    if (JSON.stringify(st) !== before)
      await this.prisma.aiChat.update({
        where: { id: chatId },
        data: {
          action: st.action ?? undefined,
          link: st.link,
        },
      });
    return r;
  }

  private async finishLocal(chatId: string, text: string) {
    const me = await this.prisma.aiChat.findUnique({ where: { id: chatId } });
    if (!me || me.status !== 'RUNNING') return { ignored: true };
    const action = me.action as unknown as ChatAction | null;
    const answer =
      text.trim() ||
      (action
        ? `${action.title}, 진행할까요?`
        : '대답을 만들지 못했어요. 다시 말씀해 주세요.');
    await this.prisma.aiChat.update({
      where: { id: chatId },
      data: {
        status: action ? 'REVIEW' : 'DONE',
        answer,
        doneAt: action ? null : new Date(),
      },
    });
    return { status: action ? 'REVIEW' : 'DONE' };
  }

  private async failLocal(chatId: string, error: string) {
    await this.prisma.aiChat.updateMany({
      where: { id: chatId, status: 'RUNNING' },
      data: {
        status: 'FAILED',
        answer: `맥미니 AI 가 답하지 못했어요: ${error.slice(0, 300)}`,
        doneAt: new Date(),
      },
    });
  }

  // ───────── AI 본사 업무 지시 (맥미니 구독 AI)

  private async buildOffice(taskId: string) {
    const o = await this.prisma.officeTask.findUnique({
      where: { id: taskId },
    });
    if (!o || !['QUEUED', 'RUNNING'].includes(o.status)) return null;
    const user = o.byId ? await loadAuthUser(this.prisma, o.byId) : null;
    if (!user) {
      await this.failOffice(taskId, '지시한 계정을 쓸 수 없어요.');
      return null;
    }
    await this.prisma.officeTask.update({
      where: { id: taskId },
      data: {
        status: 'RUNNING',
        worker: '맥미니 AI',
        startedAt: o.startedAt ?? new Date(),
      },
    });
    const files = filesOf(o.files).slice(0, 10);
    return {
      system: `${OFFICE}\n\n${await this.context(user)}${LOCAL_NOTE}`,
      prompt: [
        `업무 지시 (${o.by}님${o.team ? ` · ${o.team}` : ''}${o.role ? ` · ${o.role}` : ''}):`,
        o.text,
        ...(files.length
          ? [
              `첨부 ${files.length}개: ${files.map((f) => f.name).join(', ')} (Read 로 열어 본다. 못 여는 형식이면 결과에 그렇다고 적는다)`,
            ]
          : []),
      ].join('\n'),
      files: files.map((f) => ({ name: f.name, mime: f.mime, key: f.key })),
      // 업무 지시는 승인 대기 일을 올리지 않는다(올릴 곳이 없다): 읽는 도구만
      tools: toolSpecs(this.tools.specs(user)).filter(
        (t) => !t.name.startsWith('propose_'),
      ),
      webSearch: true,
      effort: 'high' as const,
    };
  }

  private async toolOffice(
    p: Record<string, unknown>,
    name: string,
    input: unknown,
  ) {
    if (name.startsWith('propose_'))
      return {
        text: '업무 지시에서는 승인 대기 일을 올리지 않아요. 결과에 제안으로 적어 주세요.',
        error: true,
      };
    const byId = p.commentId
      ? (
          await this.prisma.officeComment.findUnique({
            where: { id: p.commentId as string },
          })
        )?.byId
      : (
          await this.prisma.officeTask.findUnique({
            where: { id: String(p.taskId) },
          })
        )?.byId;
    const user = byId ? await loadAuthUser(this.prisma, byId) : null;
    if (!user) return { text: '지시한 계정을 쓸 수 없어요.', error: true };
    return this.tools.call(user, name, input, { action: null, link: null });
  }

  /** 오피스 카드에 남긴 '작업' 코멘트: 그 카드 내용과 앞선 코멘트를 보고 답을 단다 */
  private async buildOfficeComment(commentId: string) {
    const c = await this.prisma.officeComment.findUnique({
      where: { id: commentId },
    });
    if (!c || !c.work || c.doneAt) return null;
    const user = c.byId ? await loadAuthUser(this.prisma, c.byId) : null;
    if (!user) {
      await this.failOfficeComment(
        commentId,
        '코멘트를 단 계정을 쓸 수 없어요.',
      );
      return null;
    }
    const [card, before] = await Promise.all([
      this.officeCard(c.ref),
      this.prisma.officeComment.findMany({
        where: { ref: c.ref, createdAt: { lt: c.createdAt } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);
    const files = [...filesOf(c.files), ...card.files].slice(0, 10);
    return {
      system: `${OFFICE}\n- 이번 일은 오피스 화면 카드 하나에 달린 코멘트다. 답은 그 카드 코멘트로 달린다. 필요한 만큼만 짧게 쓴다.\n\n${await this.context(user)}${LOCAL_NOTE}`,
      prompt: [
        `카드: ${card.text}`,
        ...(before.length
          ? [
              '앞선 코멘트 (오래된 것부터):',
              ...before
                .reverse()
                .map((b) => `- ${b.by}: ${b.text.slice(0, 600)}`),
            ]
          : []),
        '',
        `${c.by}님이 남긴 일:`,
        c.text,
        ...(files.length
          ? [
              `첨부 ${files.length}개: ${files.map((f) => f.name).join(', ')} (Read 로 열어 본다)`,
            ]
          : []),
      ].join('\n'),
      tools: toolSpecs(this.tools.specs(user)).filter(
        (t) => !t.name.startsWith('propose_'),
      ),
      files: files.map((f) => ({ name: f.name, mime: f.mime, key: f.key })),
      webSearch: true,
      effort: 'high' as const,
    };
  }

  /** 코멘트가 달린 카드가 무엇인지 (업무 지시 · 승인 · 루틴 · 맥미니 작업) */
  private async officeCard(ref: string) {
    const cut = (t: string | null | undefined, n = 1500) =>
      (t ?? '').slice(0, n);
    if (ref.startsWith('rt:'))
      return { text: `루틴 ${ref.slice(3)} (오늘 실행 결과)`, files: [] };
    if (ref.startsWith('job:'))
      return { text: `맥미니 작업 ${ref.slice(4)}`, files: [] };
    const o = await this.prisma.officeTask.findUnique({ where: { id: ref } });
    if (o)
      return {
        text: `업무 지시 (${o.by}님): ${cut(o.text)}\n지금 결과: ${cut(o.result) || '(아직 없음)'}`,
        files: filesOf(o.files),
      };
    const a = await this.prisma.approval.findUnique({ where: { id: ref } });
    if (a)
      return {
        text: `승인 건: ${a.title} (${a.status})\n내용: ${cut(JSON.stringify(a.payload ?? {}), 1200)}`,
        files: [],
      };
    return { text: '(카드 정보를 찾지 못함)', files: [] };
  }

  private async finishOfficeComment(commentId: string, text: string) {
    const c = await this.prisma.officeComment.findUnique({
      where: { id: commentId },
    });
    if (!c || c.doneAt) return;
    await this.prisma.$transaction([
      this.prisma.officeComment.update({
        where: { id: commentId },
        data: { doneAt: new Date() },
      }),
      this.prisma.officeComment.create({
        data: {
          ref: c.ref,
          text: (text.trim() || '답을 만들지 못했어요.').slice(0, 4000),
          by: '맥미니 AI',
        },
      }),
    ]);
  }

  private async failOfficeComment(commentId: string, error: string) {
    const c = await this.prisma.officeComment.findUnique({
      where: { id: commentId },
    });
    if (!c || c.doneAt) return;
    await this.prisma.$transaction([
      this.prisma.officeComment.update({
        where: { id: commentId },
        data: { doneAt: new Date() },
      }),
      this.prisma.officeComment.create({
        data: {
          ref: c.ref,
          text: `맥미니 AI 가 처리하지 못했어요: ${error.slice(0, 300)}`,
          by: '맥미니 AI',
        },
      }),
    ]);
  }

  private async finishOffice(taskId: string, text: string) {
    await this.prisma.officeTask.updateMany({
      where: { id: taskId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: {
        status: 'DONE',
        result: (text.trim() || '결과를 만들지 못했어요.').slice(0, 8000),
        doneAt: new Date(),
      },
    });
  }

  private async failOffice(taskId: string, error: string) {
    // 사람이 보고 다시 시키게 '확인 필요'로
    await this.prisma.officeTask.updateMany({
      where: { id: taskId, status: { in: ['QUEUED', 'RUNNING'] } },
      data: {
        status: 'REVIEW',
        result: `맥미니 AI 가 처리하지 못했어요: ${error.slice(0, 300)}`,
        doneAt: new Date(),
      },
    });
  }

  /** 바뀌는 안내: 지금 시각, 말하는 사람, 매장 목록 */
  private async context(user: AuthUser) {
    // 폐업 매장은 매장 메뉴에서만 다룬다
    const stores = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { id: true, name: true, type: true, status: true },
      orderBy: { code: 'asc' },
    });
    const today = kstDate();
    const dow = DOW[new Date(`${today}T12:00:00+09:00`).getUTCDay()];
    const typeName = {
      DIRECT: '직영',
      FRANCHISE: '가맹',
      PARTNER: '거래처',
    } as const;
    return [
      `지금: ${kstDateTime(new Date()).replace('T', ' ').slice(0, 16)} (${dow}요일, 한국 시간)`,
      `말하는 사람: ${user.name}님`,
      `매장 (id · 이름 · 구분 · 상태):`,
      ...stores.map(
        (s) =>
          `- ${s.id} · ${s.name} · ${typeName[s.type]}${s.status === 'CLOSED' ? ' · 폐업' : ''}`,
      ),
    ].join('\n');
  }

  private async record(
    id: string,
    model: string | undefined,
    u: { input: number; output: number; cache: number },
  ) {
    const c = await this.prisma.aiChat.findUnique({
      where: { id },
      select: { userId: true },
    });
    await this.prisma.aiUsage
      .create({
        data: {
          userId: c?.userId,
          task: 'chat',
          model,
          inputTokens: u.input,
          outputTokens: u.output,
          cacheTokens: u.cache,
          refType: 'AiChat',
          refId: id,
        },
      })
      .catch((e: Error) =>
        this.logger.warn(`AI 사용량 기록 실패: ${e.message}`),
      );
  }

  private async mine(user: AuthUser, id: string) {
    const r = await this.prisma.aiChat.findUnique({ where: { id } });
    if (!r || r.userId !== user.id)
      throw new NotFoundException('대화를 찾지 못했어요.');
    return r;
  }
}

function view(r: AiChat): ChatItem {
  return {
    id: r.id,
    text: r.text,
    status: r.status as ChatStatus,
    answer: r.answer,
    action: (r.action as unknown as ChatAction | null) ?? null,
    link: r.link,
    sources: (r.sources as unknown as ChatSource[] | null) ?? [],
    createdAt: r.createdAt.toISOString(),
    doneAt: r.doneAt?.toISOString() ?? null,
  };
}

/** 도구 정의를 작업자에게 넘길 모양으로 (웹 검색처럼 서버 쪽 도구는 뺀다) */
function toolSpecs(specs: Anthropic.Beta.BetaToolUnion[]): LocalToolSpec[] {
  return specs.flatMap((t) =>
    'input_schema' in t
      ? [
          {
            name: t.name,
            description: t.description,
            input_schema: t.input_schema,
          },
        ]
      : [],
  );
}
