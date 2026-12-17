import { Injectable } from '@nestjs/common';
import type { VoiceLog } from '@prisma/client';
import type {
  VoiceLogRow,
  VoiceSummary,
  VoiceTestRun,
  VoiceUseRow,
} from '@the-besir/shared';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import type { VoiceEventDto } from './voice-log.dto';

const COUNTED = new Set([
  'wake',
  'tap',
  'cmd',
  'dictate',
  'empty',
  'close',
  'again',
  'fix',
]);

const avg = (a: number[]) =>
  a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

/** 깍두기 호출 기록 · 인식률 시험 */
@Injectable()
export class VoiceLogService {
  constructor(private readonly prisma: PrismaService) {}

  /** 대표 · 운영자는 모두의 기록을 본다 */
  private all(u: AuthUser) {
    return !!u.full || u.kind === 'OPERATOR' || u.hqRole === 'ADMIN';
  }

  async record(user: AuthUser, events: VoiceEventDto[]) {
    const now = Date.now();
    if (!events.length) return { saved: 0 };
    const r = await this.prisma.voiceLog.createMany({
      data: events.map((e) => {
        const at = e.at ? Date.parse(e.at) : NaN;
        return {
          userId: user.id,
          kind: e.kind,
          engine: e.engine,
          device: e.device ?? null,
          raw: e.raw ?? null,
          fixed: e.fixed ?? null,
          expected: e.expected ?? null,
          ok: e.ok ?? null,
          cer: e.cer ?? null,
          cerFixed: e.cerFixed ?? null,
          ms: e.ms ?? null,
          runId: e.runId ?? null,
          place: e.place ?? null,
          // 모았다 보낸 시각이 이상하면(미래 · 하루 넘게 지난 것) 받은 시각으로
          createdAt:
            Number.isFinite(at) && at <= now && now - at < 86400e3
              ? new Date(at)
              : new Date(now),
        };
      }),
    });
    return { saved: r.count };
  }

  private async load(user: AuthUser, days: number, take = 20000) {
    const since = new Date(Date.now() - days * 86400e3);
    const rows = await this.prisma.voiceLog.findMany({
      where: {
        createdAt: { gte: since },
        ...(this.all(user) ? {} : { userId: user.id }),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
    const ids = [...new Set(rows.map((r) => r.userId))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const name = new Map(users.map((u) => [u.id, u.name]));
    return { rows, name: (id: string) => name.get(id) ?? '' };
  }

  async summary(user: AuthUser, days: number): Promise<VoiceSummary> {
    const { rows, name } = await this.load(user, days);
    const use = new Map<string, VoiceUseRow & { cers: number[] }>();
    const runs = new Map<string, VoiceLog[]>();
    for (const r of rows) {
      if (r.kind === 'test') {
        const k = r.runId ?? r.id;
        runs.set(k, [...(runs.get(k) ?? []), r]);
        continue;
      }
      const engine = r.engine === 'sr' ? 'sr' : 'stt';
      const device = r.device ?? '?';
      const k = `${engine}|${device}`;
      let u = use.get(k);
      if (!u) {
        u = {
          engine,
          device,
          wake: 0,
          tap: 0,
          cmd: 0,
          dictate: 0,
          empty: 0,
          close: 0,
          again: 0,
          fix: 0,
          fixCer: null,
          cers: [],
        };
        use.set(k, u);
      }
      if (COUNTED.has(r.kind))
        (u as unknown as Record<string, number>)[r.kind]++;
      if (r.kind === 'fix' && r.cer != null) u.cers.push(r.cer);
    }
    const tests: VoiceTestRun[] = [...runs.entries()].map(([runId, L]) => {
      const cmd = L.filter((x) => !isWakeLine(x.expected));
      const wk = L.filter((x) => isWakeLine(x.expected));
      const first = L[L.length - 1];
      return {
        runId,
        at: first.createdAt.toISOString(),
        userName: name(first.userId),
        engine: first.engine === 'sr' ? 'sr' : 'stt',
        device: first.device ?? '?',
        place: first.place ?? '',
        n: cmd.length,
        ok: cmd.filter((x) => x.ok).length,
        cer: avg(cmd.flatMap((x) => (x.cer == null ? [] : [x.cer]))),
        cerFixed: avg(
          cmd.flatMap((x) => (x.cerFixed == null ? [] : [x.cerFixed])),
        ),
        wakeN: wk.length,
        wakeOk: wk.filter((x) => x.ok).length,
        ms: avg(L.flatMap((x) => (x.ms == null ? [] : [x.ms]))),
      };
    });
    return {
      days,
      scope: this.all(user) ? 'all' : 'mine',
      use: [...use.values()].map(({ cers, ...u }) => ({
        ...u,
        fixCer: avg(cers),
      })),
      tests,
    };
  }

  async rows(user: AuthUser, days: number): Promise<VoiceLogRow[]> {
    const { rows, name } = await this.load(user, days, 5000);
    return rows.map((r) => ({
      at: r.createdAt.toISOString(),
      userName: name(r.userId),
      kind: r.kind,
      engine: r.engine,
      device: r.device,
      raw: r.raw,
      fixed: r.fixed,
      expected: r.expected,
      ok: r.ok,
      cer: r.cer,
      cerFixed: r.cerFixed,
      ms: r.ms,
      runId: r.runId,
      place: r.place,
    }));
  }
}

/** 시험 문장 중 호출어만 있는 줄("깍두기야") */
export const isWakeLine = (s: string | null) =>
  !!s && /^\s*깍두기야?[\s.!?~]*$/.test(s);
