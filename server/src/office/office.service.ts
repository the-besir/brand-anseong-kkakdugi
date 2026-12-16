import { Injectable } from '@nestjs/common';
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
  kind: 'routine' | 'approval';
  note: string;
  result: string;
  log: string[];
}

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
    const [defs, runs, jobs, approvals] = await Promise.all([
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

    return {
      updated: kstStamp(now),
      tasks,
      approvals: out,
      comments: {},
    };
  }
}
