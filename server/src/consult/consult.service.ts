import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type Anthropic from '@anthropic-ai/sdk';
import type { AiConsult, Prisma } from '@prisma/client';
import {
  CONSULT_TOPIC_KEYS,
  type ChatSource,
  type ConsultItem,
} from '@the-besir/shared';
import { ClaudeClient } from '../ai/claude.client';
import { aiViaLocal, LOCAL_NOTE, LocalAiService } from '../ai/local-ai.service';
import type { AuthUser } from '../auth/auth.types';
import { collectSources } from '../chat/chat-rules';
import { kstDate } from '../common/kst';
import { StorageService } from '../files/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  checkBundle,
  checkUpload,
  consultKey,
  effortOf,
  isStale,
  pickThread,
  type StoredConsultFile,
} from './consult-rules';

/** 화면에 보이는 상담 수 (모든 주제 합쳐) */
const LIST = 120;
/** 웹 검색이 길어 멈췄다 이어 가는 횟수 상한 */
const MAX_ROUNDS = 6;

/** 바뀌지 않는 지시(프롬프트 캐시). 주제 · 날짜 · 매장은 뒤 블록에 */
const SYSTEM = `너는 안성깍두기(쭈꾸미 전문 프랜차이즈, 운영사 주식회사 푸름에프엔비) 본사의 '깍두기 상담'이다. 프랜차이즈 실무 · 법률 자문 AI로, 본사 대표 · 직원의 질문에 한국 법과 실무 기준으로 답한다.

답하는 법
- 한국어 존댓말. 첫 문단에 결론을 2~3줄로 말하고, 그 아래에 근거 · 절차 · 주의점을 정리한다.
- 마크다운을 쓴다: "## 소제목", "- " 목록, "1. " 순서, 표(| 칸 | 칸 |), 체크리스트("- [ ] 할 일"). 너무 길게 늘이지 말고 본사가 바로 쓸 수 있게.
- 법령 · 고시 · 판례 · 공정위 기준을 말할 때는 이름과 조문을 쓴다(예: 가맹사업법 제12조의4). 바뀌었을 수 있는 기준(과태료 금액, 신고 기한, 표준계약서 개정)은 web_search 로 최신을 확인하고, 확인한 것만 단정한다.
- 모르는 것, 사실관계에 따라 달라지는 것은 그렇다고 말하고 무엇을 확인해야 하는지 적는다. 지어내지 않는다.
- 법률 · 분쟁 · 계약 · 특허 · 상표 · 노무처럼 결과가 큰 답은 끝에 "※ 일반적인 정보예요. 소송 · 계약 체결 같은 중요한 결정 전에는 변호사 · 변리사 등 전문가 확인을 권해요." 한 줄을 붙인다.

첨부
- 사진 · PDF · 텍스트가 붙어 오면 그 내용을 직접 읽고 답한다. 첨부에 없는 내용을 있는 것처럼 말하지 않는다.
- 계약서 검토는 위험 조항을 표로: | 조항 | 내용 요약 | 위험도 | 이유 | 수정 문구 |. 위험도 칸에는 "상" · "중" · "하" 한 글자만 쓴다. 표 아래에 꼭 고칠 것 3가지를 따로 적는다.
- 첨부가 필요한 질문인데 첨부가 없으면 지어내지 말고 파일(PDF · 사진)을 올려 달라고 짧게 안내한다.`;

@Injectable()
export class ConsultService {
  private readonly logger = new Logger(ConsultService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeClient,
    private readonly storage: StorageService,
    private readonly local: LocalAiService,
  ) {
    local.register('ai.consult', {
      build: (p) => this.buildLocal(String(p.consultId)),
      file: (_p, f) => this.storage.download(f.key, this.storage.privateBucket),
      finish: (p, out) => this.finishLocal(String(p.consultId), out.text),
      failed: (p, err) => this.failLocal(String(p.consultId), err),
      usage: (p) => ({
        task: 'consult',
        refType: 'AiConsult',
        refId: String(p.consultId),
        userId: typeof p.userId === 'string' ? p.userId : undefined,
      }),
    });
  }

  async list(user: AuthUser): Promise<ConsultItem[]> {
    const rows = await this.prisma.aiConsult.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: LIST,
    });
    const stale = rows.filter((r) => isStale(r.status, r.createdAt));
    if (stale.length) {
      const msg = '답을 쓰다가 끊겼어요. 다시 시도해 주세요.';
      await this.prisma.aiConsult.updateMany({
        where: { id: { in: stale.map((r) => r.id) }, status: 'RUNNING' },
        data: { status: 'FAILED', answer: msg, doneAt: new Date() },
      });
      for (const r of stale) {
        r.status = 'FAILED';
        r.answer = msg;
      }
    }
    return rows.reverse().map(view);
  }

  /** 첨부 올릴 자리: 비공개 저장소(consult/)에 브라우저가 바로 올릴 서명 주소 */
  async upload(
    user: AuthUser,
    d: { name: string; mime: string; size: number },
  ) {
    const bad = checkUpload(d.mime, d.size);
    if (bad) throw new BadRequestException(bad);
    const name = d.name.trim().slice(0, 200) || '파일';
    const key = consultKey(
      name,
      kstDate().slice(0, 7),
      randomBytes(12).toString('hex'),
    );
    const uploadUrl = await this.storage.signUpload(
      key,
      this.storage.privateBucket,
      false,
    );
    const f = await this.prisma.fileObject.create({
      data: { key, name, mime: d.mime, size: d.size, uploadedBy: user.id },
    });
    return { id: f.id, uploadUrl };
  }

  async send(
    user: AuthUser,
    d: { topic: string; text: string; files?: string[] },
  ): Promise<ConsultItem> {
    if (!CONSULT_TOPIC_KEYS.includes(d.topic))
      throw new BadRequestException('없는 상담 주제예요.');
    const files = await this.attach(user, d.files);
    const text =
      d.text.trim() || (files.length ? '첨부한 자료를 검토해 주세요.' : '');
    if (!text)
      throw new BadRequestException('질문을 적거나 파일을 올려 주세요.');
    const busy = await this.prisma.aiConsult.count({
      where: { userId: user.id, topic: d.topic, status: 'RUNNING' },
    });
    if (busy)
      throw new BadRequestException(
        '앞 질문의 답을 쓰는 중이에요. 조금만 기다려 주세요.',
      );
    const row = await this.prisma.aiConsult.create({
      data: {
        userId: user.id,
        topic: d.topic,
        text: text.slice(0, 8000),
        files: files.length
          ? (files as unknown as Prisma.InputJsonValue)
          : undefined,
      },
    });
    this.kick(user, row.id);
    return view(row);
  }

  /** 실패한 것 다시 시도 */
  async retry(user: AuthUser, id: string): Promise<ConsultItem> {
    const r = await this.mine(user, id);
    if (r.status !== 'FAILED')
      throw new BadRequestException('다시 시도할 것이 없어요.');
    const saved = await this.prisma.aiConsult.update({
      where: { id },
      data: {
        status: 'RUNNING',
        answer: null,
        sources: undefined,
        doneAt: null,
        createdAt: new Date(),
      },
    });
    this.kick(user, id);
    return view(saved);
  }

  /** 새 상담: 그 주제의 대화와 첨부를 지운다 */
  async clear(user: AuthUser, topic: string) {
    const rows = await this.prisma.aiConsult.findMany({
      where: { userId: user.id, topic },
    });
    const files = rows.flatMap((r) => filesOf(r.files));
    await this.prisma.aiConsult.deleteMany({
      where: { userId: user.id, topic, status: { not: 'RUNNING' } },
    });
    if (files.length) {
      await this.storage.remove(
        files.map((f) => f.key),
        this.storage.privateBucket,
      );
      await this.prisma.fileObject
        .deleteMany({ where: { id: { in: files.map((f) => f.id) } } })
        .catch(() => undefined);
    }
    return { ok: true };
  }

  // ───────── 답 쓰기

  private kick(user: AuthUser, id: string) {
    if (aiViaLocal()) {
      // 맥미니 구독 AI 가 가져가 답한다 (첨부는 작업자가 받아 Read 로 읽는다)
      void this.local
        .enqueue('ai.consult', { consultId: id, userId: user.id })
        .catch((e: Error) =>
          this.logger.error(`깍두기 상담 맡기기 실패 ${id}: ${e.message}`),
        );
      return;
    }
    void this.answer(user, id).catch((e: Error) =>
      this.logger.error(`깍두기 상담 답 실패 ${id}: ${e.message}`),
    );
  }

  private async answer(user: AuthUser, id: string) {
    let data: Prisma.AiConsultUpdateInput;
    try {
      const r = await this.converse(user, id);
      data = {
        status: 'DONE',
        answer: r.text || '답변을 받지 못했어요.',
        sources: r.sources.length
          ? (r.sources as unknown as Prisma.InputJsonValue)
          : undefined,
        doneAt: new Date(),
      };
    } catch (e) {
      data = {
        status: 'FAILED',
        answer: `답변을 가져오지 못했어요: ${(e as Error).message}`,
        doneAt: new Date(),
      };
    }
    await this.prisma.aiConsult.update({ where: { id }, data });
  }

  private async converse(user: AuthUser, id: string) {
    const me = await this.prisma.aiConsult.findUnique({ where: { id } });
    if (!me) throw new Error('상담을 찾지 못했어요.');
    const rows = await this.prisma.aiConsult.findMany({
      where: { userId: user.id, topic: me.topic },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const myFiles = filesOf(me.files);
    const { history, reattach } = pickThread(
      rows.map((r) => ({ ...r, files: filesOf(r.files) })),
      id,
      myFiles.length > 0,
    );

    const messages: Anthropic.Beta.BetaMessageParam[] = [];
    for (const h of history) {
      const names = h.files.length
        ? `[첨부: ${h.files.map((f) => f.name).join(', ')}] `
        : '';
      const blocks = h.id === reattach ? await this.blocks(h.files) : [];
      messages.push({
        role: 'user',
        content: [...blocks, { type: 'text', text: names + h.text }],
      });
      messages.push({ role: 'assistant', content: h.answer! });
    }
    messages.push({
      role: 'user',
      content: [
        ...(await this.blocks(myFiles)),
        { type: 'text', text: me.text },
      ],
    });

    const anyFiles = myFiles.length > 0 || !!reattach;
    const system: Anthropic.Beta.BetaTextBlockParam[] = [
      { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: await this.context(me.topic, anyFiles) },
    ];
    const tools: Anthropic.Beta.BetaToolUnion[] = [
      {
        type: 'web_search_20260318',
        name: 'web_search',
        max_uses: 5,
        user_location: {
          type: 'approximate',
          country: 'KR',
          timezone: 'Asia/Seoul',
        },
      },
    ];

    const out: unknown[] = [];
    const usage = { input: 0, output: 0, cache: 0 };
    let model: string | undefined;
    try {
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const res = await this.claude.converse({
          max_tokens: 16000,
          output_config: { effort: effortOf(me.topic) },
          system,
          tools,
          messages,
        });
        model = res.model;
        usage.input += res.usage.input_tokens;
        usage.output += res.usage.output_tokens;
        usage.cache += res.usage.cache_read_input_tokens ?? 0;
        out.push(...res.content);
        if (res.stop_reason === 'refusal')
          throw new Error('이 질문에는 답할 수 없어요.');
        if (res.stop_reason === 'pause_turn') {
          messages.push({ role: 'assistant', content: res.content });
          continue;
        }
        const text = out
          .flatMap((b) => {
            const x = b as { type?: string; text?: string };
            return x.type === 'text' && x.text ? [x.text] : [];
          })
          .join('')
          .trim();
        return { text, sources: collectSources(out, 6) };
      }
      throw new Error(
        '찾아볼 것이 너무 많아 멈췄어요. 질문을 좁혀 다시 물어봐 주세요.',
      );
    } finally {
      await this.record(id, model, usage);
    }
  }

  // ───────── 맥미니 구독 AI (AI_VIA=local)

  private async buildLocal(id: string) {
    const me = await this.prisma.aiConsult.findUnique({ where: { id } });
    if (!me || me.status !== 'RUNNING' || isStale(me.status, me.createdAt))
      return null;
    const rows = await this.prisma.aiConsult.findMany({
      where: { userId: me.userId, topic: me.topic },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const myFiles = filesOf(me.files);
    const { history, reattach } = pickThread(
      rows.map((r) => ({ ...r, files: filesOf(r.files) })),
      id,
      myFiles.length > 0,
    );
    // 이번 첨부 + (이번에 없으면) 앞 대화에서 다시 볼 첨부
    const again = reattach
      ? (history.find((h) => h.id === reattach)?.files ?? [])
      : [];
    const files = [...myFiles, ...again];
    const prompt = [
      ...(history.length
        ? [
            '앞 상담 (같은 주제):',
            ...history.map((h) => {
              const names = h.files.length
                ? `[첨부: ${h.files.map((f) => f.name).join(', ')}] `
                : '';
              return `질문: ${names}${h.text}\n답: ${h.answer}`;
            }),
            '',
            '이번 질문:',
          ]
        : []),
      (myFiles.length
        ? `[첨부: ${myFiles.map((f) => f.name).join(', ')}] `
        : '') + me.text,
    ].join('\n');
    return {
      system: `${SYSTEM}\n\n${await this.context(me.topic, files.length > 0)}${LOCAL_NOTE}`,
      prompt,
      files: files.map((f) => ({ name: f.name, mime: f.mime, key: f.key })),
      webSearch: true,
      effort: effortOf(me.topic),
    };
  }

  private async finishLocal(id: string, text: string) {
    await this.prisma.aiConsult.updateMany({
      where: { id, status: 'RUNNING' },
      data: {
        status: 'DONE',
        answer: text.trim() || '답변을 받지 못했어요.',
        doneAt: new Date(),
      },
    });
  }

  private async failLocal(id: string, error: string) {
    await this.prisma.aiConsult.updateMany({
      where: { id, status: 'RUNNING' },
      data: {
        status: 'FAILED',
        answer: `답변을 가져오지 못했어요: 맥미니 AI ${error.slice(0, 300)}`,
        doneAt: new Date(),
      },
    });
  }

  /** 첨부 → Claude 입력 블록 (PDF 는 문서, 사진은 이미지, 텍스트는 글 문서) */
  private async blocks(
    files: StoredConsultFile[],
  ): Promise<Anthropic.Beta.BetaContentBlockParam[]> {
    const out: Anthropic.Beta.BetaContentBlockParam[] = [];
    for (const f of files) {
      const buf = await this.storage.download(
        f.key,
        this.storage.privateBucket,
      );
      if (f.mime === 'application/pdf')
        out.push({
          type: 'document',
          title: f.name,
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: buf.toString('base64'),
          },
        });
      else if (f.mime === 'text/plain')
        out.push({
          type: 'document',
          title: f.name,
          source: {
            type: 'text',
            media_type: 'text/plain',
            data: buf.toString('utf8'),
          },
        });
      else
        out.push({
          type: 'image',
          source: {
            type: 'base64',
            media_type: f.mime as
              'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif',
            data: buf.toString('base64'),
          },
        });
    }
    return out;
  }

  /** 바뀌는 안내: 주제, 오늘, 매장 */
  private async context(topic: string, anyFiles: boolean) {
    const stores = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { name: true, type: true },
      orderBy: { code: 'asc' },
    });
    const n = (t: string) => stores.filter((s) => s.type === t).length;
    return [
      `상담 주제: ${topic}`,
      `오늘: ${kstDate()} (한국 시간)`,
      `매장: 운영 ${stores.length}곳 (직영 ${n('DIRECT')} · 가맹 ${n('FRANCHISE')}) — ${stores.map((s) => s.name).join(', ')}`,
      anyFiles
        ? ''
        : '이번 질문에는 첨부 파일이 없어요. 첨부 자료를 전제로 답을 지어내지 말고, 필요하면 파일을 올려 달라고 안내하세요.',
    ]
      .filter(Boolean)
      .join('\n');
  }

  /** 붙일 첨부: 이 사람이 상담 첨부로 올린 파일만 */
  private async attach(
    user: AuthUser,
    ids?: string[],
  ): Promise<StoredConsultFile[]> {
    const want = [...new Set(ids ?? [])];
    if (!want.length) return [];
    const L = await this.prisma.fileObject.findMany({
      where: { id: { in: want }, key: { startsWith: 'consult/' } },
    });
    if (L.length !== want.length)
      throw new BadRequestException(
        '첨부파일을 찾지 못했어요. 다시 올려 주세요.',
      );
    if (L.some((f) => f.uploadedBy !== user.id))
      throw new BadRequestException('다른 사람이 올린 첨부예요.');
    const bad = checkBundle(L);
    if (bad) throw new BadRequestException(bad);
    return want.map((fid) => {
      const f = L.find((x) => x.id === fid)!;
      return { id: f.id, key: f.key, name: f.name, mime: f.mime, size: f.size };
    });
  }

  private async record(
    id: string,
    model: string | undefined,
    u: { input: number; output: number; cache: number },
  ) {
    if (!u.input && !u.output) return;
    const c = await this.prisma.aiConsult.findUnique({
      where: { id },
      select: { userId: true },
    });
    await this.prisma.aiUsage
      .create({
        data: {
          userId: c?.userId,
          task: 'consult',
          model,
          inputTokens: u.input,
          outputTokens: u.output,
          cacheTokens: u.cache,
          refType: 'AiConsult',
          refId: id,
        },
      })
      .catch((e: Error) =>
        this.logger.warn(`AI 사용량 기록 실패: ${e.message}`),
      );
  }

  private async mine(user: AuthUser, id: string) {
    const r = await this.prisma.aiConsult.findUnique({ where: { id } });
    if (!r || r.userId !== user.id)
      throw new NotFoundException('상담을 찾지 못했어요.');
    return r;
  }
}

function filesOf(v: unknown): StoredConsultFile[] {
  return Array.isArray(v) ? (v as StoredConsultFile[]) : [];
}

function view(r: AiConsult): ConsultItem {
  return {
    id: r.id,
    topic: r.topic,
    text: r.text,
    files: filesOf(r.files).map(({ id, name, mime, size }) => ({
      id,
      name,
      mime,
      size,
    })),
    status: r.status as ConsultItem['status'],
    answer: r.answer,
    sources: (r.sources as unknown as ChatSource[] | null) ?? [],
    createdAt: r.createdAt.toISOString(),
    doneAt: r.doneAt?.toISOString() ?? null,
  };
}
