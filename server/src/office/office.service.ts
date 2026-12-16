import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { OfficeTaskStatus } from '@prisma/client';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import {
  kstStamp,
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
  log: string[];
}

export interface Comment {
  at: string;
  by: string;
  text: string;
  files: unknown[];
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
  ) {}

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
    for (const o of orders) {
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
        log: [],
      });
    }

    const comments: Record<string, Comment[]> = {};
    const rows = await this.prisma.officeComment.findMany({
      where: { ref: { in: tasks.map((t) => t.id) } },
      orderBy: { createdAt: 'asc' },
    });
    for (const c of rows) {
      (comments[c.ref] ??= []).push({
        at: kstStamp(c.createdAt),
        by: c.by,
        text: c.text,
        files: [],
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
    d: { text?: string; team?: string; role?: string },
  ) {
    const text = (d.text ?? '').trim();
    if (!text) throw new BadRequestException('무엇을 시킬지 적어 주세요.');
    const o = await this.prisma.officeTask.create({
      data: {
        text: text.slice(0, 4000),
        team: d.team?.slice(0, 40) || null,
        role: d.role?.slice(0, 40) || null,
        by: actor.name,
        byId: actor.id,
      },
    });
    return { ok: true, id: o.id };
  }

  /** 오피스 화면 과제 코멘트. work 면 AI 가 처리할 일로 남긴다 */
  async comment(
    actor: AuthUser,
    d: { ref?: string; text?: string; work?: boolean },
  ) {
    const text = (d.text ?? '').trim();
    if (!d.ref) throw new BadRequestException('과제 번호가 없어요.');
    if (!text) throw new BadRequestException('코멘트를 적어 주세요.');
    await this.prisma.officeComment.create({
      data: {
        ref: d.ref.slice(0, 120),
        text: text.slice(0, 4000),
        by: actor.name,
        byId: actor.id,
        work: !!d.work,
      },
    });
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
    return {
      orders: orders.map((o) => ({
        id: o.id,
        text: o.text,
        team: o.team,
        role: o.role,
        status: o.status,
        by: o.by,
        at: kstStamp(o.createdAt),
      })),
      comments: comments.map((c) => ({
        id: c.id,
        taskId: c.ref,
        text: c.text,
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
