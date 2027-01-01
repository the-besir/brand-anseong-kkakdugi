import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OfficeTaskStatus, Prisma } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import { aiViaLocal, LocalAiService } from '../ai/local-ai.service';
import type { AuthUser } from '../auth/auth.types';
import { kstDate } from '../common/kst';
import { StorageService } from '../files/storage.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import {
  filesOf,
  kstStamp,
  officeKey,
  type OfficeFile,
  seatOfApproval,
  seatOfJob,
  seatOfRoutine,
  statusOfApproval,
  summaryText,
  taskStatusOfRun,
} from './office-rules';

/** 오피스 화면 한 과제 (admin/public/office/index.html liveIngest 가 읽는 모양) */
export interface Task {
  id: string;
  title: string;
  team: string;
  role: string;
  status: string;
  at: string;
  doneAt: string;
  okAt: string;
  decidedBy: string;
  by: string;
  kind: 'routine' | 'approval' | 'order';
  note: string;
  result: string;
  log: unknown[];
}

export interface Comment {
  at: string;
  by: string;
  text: string;
  files: ShownFile[];
}

/** 화면 · AI 에 주는 첨부 (주소는 7일짜리 서명 주소) */
export interface ShownFile {
  id: string;
  name: string;
  mime: string;
  url: string;
}

const STATUS_OF_ORDER: Record<OfficeTaskStatus, string> = {
  QUEUED: 'queued',
  RUNNING: 'working',
  REVIEW: 'check',
  DONE: 'done',
  CANCELED: 'cancel',
};

const MANUAL_JOBS = [
  'naver.review-reply',
  'naver.login',
  'instagram.comment-reply',
  'instagram.login',
];
const JOB_TITLE: Record<string, string> = {
  'naver.review-reply': '스마트플레이스 리뷰 답글 등록',
  'naver.login': '맥미니 네이버 로그인',
  'naver.session-check': '맥미니 네이버 로그인 확인',
  'profile.delete': '맥미니 계정 로그인 지우기',
  'naver.bizes': '네이버 개발사 계정 관리 업체 확인',
  'instagram.comment-reply': '인스타 댓글 답글 달기',
  'instagram.login': '맥미니 인스타 로그인',
};

/**
 * AI 본사(/office) 실시간 화면 데이터. 기존 '오피스 기록'(Apps Script) 대신
 * 오늘의 루틴 실행 · 맥미니 작업 · 승인함을 화면 형식으로 바꿔 준다.
 */
@Injectable()
export class OfficeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly routines: RoutinesService,
    private readonly storage: StorageService,
    private readonly local: LocalAiService,
  ) {}

  /** 서명 주소 보관: 화면이 몇 초마다 읽어도 저장소에 매번 묻지 않게 (6일 보관, 주소는 7일 유효) */
  private readonly signed = new Map<string, { url: string; at: number }>();

  private async show(lists: OfficeFile[][]): Promise<ShownFile[][]> {
    const now = Date.now();
    const need = [
      ...new Set(
        lists
          .flat()
          .map((f) => f.key)
          .filter((k) => {
            const c = this.signed.get(k);
            return !c || now - c.at > 6 * 86_400_000;
          }),
      ),
    ];
    if (need.length) {
      const got = await this.storage.signDownloads(need).catch(() => ({}));
      for (const [k, url] of Object.entries(got))
        this.signed.set(k, { url, at: now });
    }
    return lists.map((l) =>
      l.flatMap((f) => {
        const url = this.signed.get(f.key)?.url;
        return url ? [{ id: f.id, name: f.name, mime: f.mime, url }] : [];
      }),
    );
  }

  /** 첨부 올릴 자리: 비공개 저장소에 바로 올릴 서명 주소 */
  async upload(
    actor: AuthUser,
    d: { name: string; mime: string; size: number },
  ) {
    const name = d.name.trim().slice(0, 200) || '파일';
    const key = officeKey(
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
      data: {
        key,
        name,
        mime: d.mime.slice(0, 100) || 'application/octet-stream',
        size: d.size,
        uploadedBy: actor.id,
      },
    });
    return { id: f.id, uploadUrl };
  }

  /** 지시 · 코멘트에 붙일 첨부: 이 사람이 업무 첨부로 올린 파일만 */
  private async attach(actor: AuthUser, ids?: string[]) {
    const want = [...new Set(ids ?? [])].slice(0, 6);
    if (!want.length) return [];
    const L = await this.prisma.fileObject.findMany({
      where: { id: { in: want }, key: { startsWith: 'office/' } },
    });
    if (L.length !== want.length)
      throw new BadRequestException(
        '첨부파일을 찾지 못했어요. 다시 올려 주세요.',
      );
    if (L.some((f) => f.uploadedBy && f.uploadedBy !== actor.id))
      throw new BadRequestException('다른 사람이 올린 첨부예요.');
    return want.map((id) => {
      const f = L.find((x) => x.id === id)!;
      return { id: f.id, key: f.key, name: f.name, mime: f.mime, size: f.size };
    });
  }

  async feed() {
    const now = new Date();
    // 오늘 0시 (KST)
    const kst = new Date(now.getTime() + 9 * 3600_000);
    const start = new Date(
      Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()) -
        9 * 3600_000,
    );
    const [defs, runs, jobs, approvals, orders] = await Promise.all([
      this.routines.list(),
      this.prisma.routineRun.findMany({
        where: { startedAt: { gte: start }, status: { not: 'skipped' } },
        orderBy: { startedAt: 'asc' },
      }),
      this.prisma.job.findMany({
        where: { kind: { in: MANUAL_JOBS }, createdAt: { gte: start } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.approval.findMany({
        where: {
          OR: [{ status: 'PENDING' }, { updatedAt: { gte: start } }],
        },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
      this.prisma.officeTask.findMany({
        where: {
          OR: [
            { status: { in: ['QUEUED', 'RUNNING', 'REVIEW'] } },
            { updatedAt: { gte: start } },
          ],
        },
        orderBy: { createdAt: 'asc' },
        take: 200,
      }),
    ]);
    const label = new Map(defs.map((d) => [d.key, d.label]));
    const userIds = [
      ...new Set(
        approvals
          .flatMap((a) => [a.requestedBy, a.decidedBy])
          .filter((x): x is string => !!x && !x.includes(':')),
      ),
    ];
    const users = new Map(
      (
        await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true },
        })
      ).map((u) => [u.id, u.name]),
    );
    const nameOf = (id: string | null) =>
      !id ? '' : id.includes(':') ? '' : (users.get(id) ?? '');

    const tasks: Task[] = [];

    // 루틴: 하루에 여러 번 도는 것도 루틴마다 한 장으로 (마지막 실행 상태)
    const byKey = new Map<string, typeof runs>();
    for (const r of runs)
      byKey.set(r.routineKey, [...(byKey.get(r.routineKey) ?? []), r]);
    for (const [key, L] of byKey) {
      const last = L[L.length - 1];
      const [team, role] = seatOfRoutine(key);
      const fails = L.filter((r) => r.status === 'failed').length;
      tasks.push({
        id: `rt:${key}`,
        title:
          (label.get(key) ?? key) +
          (L.length > 1 ? ` · 오늘 ${L.length}회` : ''),
        team,
        role,
        status: taskStatusOfRun(last.status),
        at: kstStamp(L[0].startedAt),
        doneAt: kstStamp(last.finishedAt),
        okAt: '',
        decidedBy: '',
        by: '루틴',
        kind: 'routine',
        note: fails ? `실패 ${fails}회` : '',
        result:
          last.status === 'failed'
            ? `실패: ${last.error ?? ''}`.slice(0, 300)
            : summaryText(last.summary),
        log: L.slice(-30).map(
          (r) =>
            `${kstStamp(r.startedAt).slice(11)} ${r.status}${r.error ? ` · ${r.error.slice(0, 80)}` : ''}`,
        ),
      });
    }

    // 맥미니에서 사람이 시킨 작업 (답글 등록 · 로그인)
    for (const j of jobs) {
      const [team, role] = seatOfJob(j.kind);
      const st =
        j.status === 'DONE'
          ? 'done'
          : j.status === 'FAILED' || j.status === 'CANCELED'
            ? 'check'
            : 'working';
      tasks.push({
        id: `job:${j.id}`,
        title: JOB_TITLE[j.kind] ?? j.kind,
        team,
        role,
        status: st,
        at: kstStamp(j.createdAt),
        doneAt: kstStamp(j.finishedAt),
        okAt: '',
        decidedBy: '',
        by: '자동',
        kind: 'routine',
        note: '',
        result: st === 'check' ? `실패: ${j.error ?? ''}` : '',
        log: [],
      });
    }

    // 승인함: 기다리는 것 전부 + 오늘 결정된 것
    const out = approvals.map((a, i) => {
      const p = (a.payload ?? {}) as Record<string, unknown>;
      const [team, role] = seatOfApproval(
        a.kind,
        typeof p.channel === 'string' ? p.channel : undefined,
      );
      const [ts, as] = statusOfApproval(a.status);
      const who = nameOf(a.requestedBy);
      tasks.push({
        id: a.id,
        title: a.title,
        team,
        role,
        status: ts,
        at: kstStamp(a.createdAt),
        doneAt: kstStamp(a.createdAt),
        okAt: kstStamp(a.decidedAt),
        decidedBy: nameOf(a.decidedBy),
        by: who ? `${who} 지시` : '자동',
        kind: 'approval',
        note: a.reason ?? '',
        result:
          a.status === 'FAILED'
            ? `실패: ${a.error ?? ''}`
            : summaryText(p.body ?? p.caption ?? p.text ?? ''),
        log: [],
      });
      return {
        no: i + 1,
        ref: a.id,
        title: a.title,
        team,
        status: as,
        act: true,
        decidedBy: nameOf(a.decidedBy),
        at: kstStamp(a.createdAt),
        okAt: kstStamp(a.decidedAt),
        v: 1,
      };
    });

    // 본사가 화면에서 남긴 업무 지시 (연결된 AI 가 처리)
    const orderFiles = await this.show(orders.map((o) => filesOf(o.files)));
    for (const [i, o] of orders.entries()) {
      const fl = orderFiles[i];
      tasks.push({
        id: o.id,
        title: o.text.split('\n')[0].slice(0, 60),
        team: o.team || 'AI·홈페이지팀',
        role: o.role || '깍두기 AI',
        status: STATUS_OF_ORDER[o.status],
        at: kstStamp(o.createdAt),
        doneAt: kstStamp(o.doneAt),
        okAt: '',
        decidedBy: '',
        by: `${o.by} 지시`,
        kind: 'order',
        note: o.worker ? `처리: ${o.worker}` : '',
        result:
          o.result ??
          (o.status === 'QUEUED' ? 'AI 가 가져가길 기다리는 중' : ''),
        // 지시에 붙인 첨부는 진행 기록 첫 줄에 보여 준다
        log: fl.length
          ? [
              {
                at: kstStamp(o.createdAt),
                type: 'comment',
                text: `지시 첨부 ${fl.length}개`,
                who: o.by,
                files: fl,
              },
            ]
          : [],
      });
    }

    const comments: Record<string, Comment[]> = {};
    const rows = await this.prisma.officeComment.findMany({
      where: { ref: { in: tasks.map((t) => t.id) } },
      orderBy: { createdAt: 'asc' },
    });
    const rowFiles = await this.show(rows.map((c) => filesOf(c.files)));
    for (const [i, c] of rows.entries()) {
      (comments[c.ref] ??= []).push({
        at: kstStamp(c.createdAt),
        by: c.by,
        text: c.text,
        files: rowFiles[i],
      });
    }

    return {
      updated: kstStamp(now),
      tasks,
      approvals: out,
      comments,
    };
  }

  /** 오피스 화면 '업무 지시' */
  async order(
    actor: AuthUser,
    d: { text?: string; team?: string; role?: string; files?: string[] },
  ) {
    const files = await this.attach(actor, d.files);
    const text =
      (d.text ?? '').trim() || (files.length ? '첨부 자료 확인' : '');
    if (!text) throw new BadRequestException('무엇을 시킬지 적어 주세요.');
    const o = await this.prisma.officeTask.create({
      data: {
        files: files.length
          ? (files as unknown as Prisma.InputJsonValue)
          : undefined,
        text: text.slice(0, 4000),
        team: d.team?.slice(0, 40) || null,
        role: d.role?.slice(0, 40) || null,
        by: actor.name,
        byId: actor.id,
      },
    });
    // 맥미니 구독 AI 가 가져가 처리한다 (아니면 연결된 AI 커넥터가 office_work 로 가져간다)
    if (aiViaLocal())
      await this.local.enqueue(
        'ai.office',
        { taskId: o.id, userId: actor.id },
        { maxAttempts: 2 },
      );
    return { ok: true, id: o.id };
  }

  /** 오피스 화면 과제 코멘트. work 면 AI 가 처리할 일로 남긴다 */
  async comment(
    actor: AuthUser,
    d: { ref?: string; text?: string; work?: boolean; files?: string[] },
  ) {
    if (!d.ref) throw new BadRequestException('과제 번호가 없어요.');
    const files = await this.attach(actor, d.files);
    const text = (d.text ?? '').trim() || (files.length ? '(첨부파일)' : '');
    if (!text) throw new BadRequestException('코멘트를 적어 주세요.');
    const c = await this.prisma.officeComment.create({
      data: {
        files: files.length
          ? (files as unknown as Prisma.InputJsonValue)
          : undefined,
        ref: d.ref.slice(0, 120),
        text: text.slice(0, 4000),
        by: actor.name,
        byId: actor.id,
        work: !!d.work,
      },
    });
    // '작업' 코멘트는 맥미니 구독 AI 가 가져가 카드에 답을 단다
    if (c.work && aiViaLocal())
      await this.local.enqueue(
        'ai.office',
        { commentId: c.id, userId: actor.id },
        { maxAttempts: 2 },
      );
    return { ok: true };
  }

  // ── 연결된 AI 가 쓰는 것 (MCP 도구) ──

  /** 처리할 일: 기다리는 · 처리 중 지시와 아직 처리 안 한 '작업' 코멘트 */
  async work() {
    const [orders, comments] = await Promise.all([
      this.prisma.officeTask.findMany({
        where: { status: { in: ['QUEUED', 'RUNNING'] } },
        orderBy: { createdAt: 'asc' },
        take: 50,
      }),
      this.prisma.officeComment.findMany({
        where: { work: true, doneAt: null },
        orderBy: { createdAt: 'asc' },
        take: 50,
      }),
    ]);
    const [of, cf] = await Promise.all([
      this.show(orders.map((o) => filesOf(o.files))),
      this.show(comments.map((c) => filesOf(c.files))),
    ]);
    return {
      orders: orders.map((o, i) => ({
        id: o.id,
        text: o.text,
        files: of[i],
        team: o.team,
        role: o.role,
        status: o.status,
        by: o.by,
        at: kstStamp(o.createdAt),
      })),
      comments: comments.map((c, i) => ({
        id: c.id,
        taskId: c.ref,
        text: c.text,
        files: cf[i],
        by: c.by,
        at: kstStamp(c.createdAt),
      })),
    };
  }

  /** 지시 처리 상태 바꾸기 · 결과 남기기 */
  async report(
    id: string,
    worker: string,
    d: { status: 'RUNNING' | 'REVIEW' | 'DONE'; result?: string },
  ) {
    const o = await this.prisma.officeTask.findUnique({ where: { id } });
    if (!o) throw new NotFoundException('없는 업무 지시예요.');
    if (o.status === 'CANCELED' || o.status === 'DONE') {
      throw new BadRequestException('이미 끝난 업무 지시예요.');
    }
    const now = new Date();
    await this.prisma.officeTask.update({
      where: { id },
      data: {
        status: d.status,
        worker,
        ...(d.result != null ? { result: d.result.slice(0, 8000) } : {}),
        ...(o.startedAt ? {} : { startedAt: now }),
        ...(d.status === 'RUNNING' ? {} : { doneAt: now }),
      },
    });
    return { ok: true };
  }

  /** '작업' 코멘트에 답하고 처리 완료로 */
  async answer(commentId: string, worker: string, text: string) {
    const c = await this.prisma.officeComment.findUnique({
      where: { id: commentId },
    });
    if (!c) throw new NotFoundException('없는 코멘트예요.');
    await this.prisma.$transaction([
      this.prisma.officeComment.update({
        where: { id: commentId },
        data: { doneAt: new Date() },
      }),
      this.prisma.officeComment.create({
        data: { ref: c.ref, text: text.slice(0, 4000), by: worker },
      }),
    ]);
    return { ok: true };
  }
}
