import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { Prisma, type Routine, type RoutineRun } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  describeCron,
  kstParts,
  latestSlot,
  parseCron,
  type Cron,
} from './cron';

export interface RoutineCtx {
  runId: string;
  trigger: 'cron' | 'manual';
  /** 예정 시각 'YYYY-MM-DDTHH:mm' (한국 시간) */
  slot: string;
  hour: number;
}
export interface RoutineDef {
  key: string;
  label: string;
  desc: string;
  /** 기본 일정 (cron). DB Routine.schedule 로 덮어쓸 수 있다 */
  schedule: string;
  /** 처음 만들 때 켤지 (기본 켬) */
  enabledByDefault?: boolean;
  /** 2차 기능(발주 · 물류 · 회계 · 정산 · 전자계약) 루틴. 환경 변수 PHASE2=on 일 때만 돈다 */
  phase2?: boolean;
  /** 결과 요약(JSON). status 에 'partial' · 'skipped' 를 넣을 수 있다 (없으면 ok) */
  run: (ctx: RoutineCtx) => Promise<Record<string, unknown>>;
}

/**
 * 루틴 엔진 (기존 어사이드 루틴 대체). 정의는 각 기능 모듈이 define 으로 붙이고, 켜고 끄기 · 일정은 DB(Routine)에 둔다.
 * 1분마다 일정이 된 루틴을 실행한다. 실행 기록 id 를 "키@예정 시각"으로 써서 서버가 여러 대여도 한 번만 돈다.
 * 작업을 처리하는 프로세스(JOB_WORKER 가 off 가 아닌 곳)에서만 돈다. ROUTINES=off 로 끌 수 있다.
 */
@Injectable()
export class RoutinesService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(RoutinesService.name);
  private readonly defs = new Map<string, RoutineDef>();
  private readonly done = new Set<string>();
  private readonly running = new Set<string>();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  define(def: RoutineDef) {
    parseCron(def.schedule);
    this.defs.set(def.key, def);
  }

  onApplicationBootstrap() {
    if (process.env.JOB_WORKER === 'off' || process.env.ROUTINES === 'off')
      return;
    this.timer = setInterval(
      () => void this.tick().catch((e: Error) => this.logger.warn(e.message)),
      60_000,
    );
    setTimeout(
      () => void this.tick().catch((e: Error) => this.logger.warn(e.message)),
      5_000,
    );
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  private async states() {
    const rows = await this.prisma.routine.findMany();
    return new Map(rows.map((r) => [r.key, r]));
  }

  private cronOf(def: RoutineDef, st?: Routine): Cron {
    try {
      return parseCron(st?.schedule || def.schedule);
    } catch {
      return parseCron(def.schedule);
    }
  }

  private enabled(def: RoutineDef, st?: Routine) {
    if (def.phase2 && process.env.PHASE2 !== 'on') return false;
    return st ? st.enabled : def.enabledByDefault !== false;
  }

  async tick(now = new Date()) {
    const st = await this.states();
    for (const def of this.defs.values()) {
      if (!this.enabled(def, st.get(def.key))) continue;
      const t = latestSlot(this.cronOf(def, st.get(def.key)), now);
      if (!t) continue;
      const id = `${def.key}@${t.slot}`;
      if (this.done.has(id)) continue;
      this.done.add(id);
      if (this.done.size > 5000) this.done.clear();
      void this.run(def, 'cron', t.slot, id);
    }
  }

  /** 실행. 같은 id 가 이미 있으면(다른 서버가 먼저 돌렸으면) 건너뛴다 */
  private async run(
    def: RoutineDef,
    trigger: 'cron' | 'manual',
    slot: string,
    id?: string,
  ) {
    if (this.running.has(def.key)) return null;
    let run: RoutineRun;
    try {
      run = await this.prisma.routineRun.create({
        data: {
          ...(id ? { id } : {}),
          routineKey: def.key,
          trigger,
          startedAt: new Date(),
          status: 'running',
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        return null;
      throw e;
    }
    this.running.add(def.key);
    const hour = Number(slot.slice(11, 13));
    let status = 'ok';
    let summary: Prisma.InputJsonValue | undefined;
    let error: string | null = null;
    try {
      const r = await def.run({ runId: run.id, trigger, slot, hour });
      summary = r as Prisma.InputJsonValue;
      status = typeof r.status === 'string' ? r.status : 'ok';
    } catch (e) {
      status = 'failed';
      error = (e as Error).message.slice(0, 1000);
      this.logger.warn(`루틴 ${def.key} 실패: ${error}`);
    } finally {
      this.running.delete(def.key);
    }
    const prev = await this.prisma.routine.findUnique({
      where: { key: def.key },
    });
    await this.prisma.routineRun.update({
      where: { id: run.id },
      data: { finishedAt: new Date(), status, summary, error },
    });
    await this.prisma.routine.upsert({
      where: { key: def.key },
      create: {
        key: def.key,
        enabled: def.enabledByDefault !== false,
        lastRunAt: run.startedAt,
        lastStatus: status,
      },
      update: { lastRunAt: run.startedAt, lastStatus: status },
    });
    // 실패로 바뀌었을 때만 알린다 (계속 실패해도 한 번)
    if (status === 'failed' && prev?.lastStatus !== 'failed')
      await this.notifications
        .notifyHqAdmins({
          kind: 'routine.failed',
          title: `루틴 실패: ${def.label}`,
          body: error ?? '',
          link: '/routines',
        })
        .catch(() => {});
    return { id: run.id, status, summary, error };
  }

  async list() {
    const st = await this.states();
    const last = await this.prisma.routineRun.findMany({
      where: { routineKey: { in: [...this.defs.keys()] } },
      orderBy: { startedAt: 'desc' },
      distinct: ['routineKey'],
    });
    const lastBy = new Map(last.map((r) => [r.routineKey, r]));
    const now = new Date();
    return [...this.defs.values()].map((d) => {
      const s = st.get(d.key);
      const schedule = s?.schedule || d.schedule;
      return {
        key: d.key,
        label: d.label,
        desc: d.desc,
        schedule,
        defaultSchedule: d.schedule,
        scheduleText: describeCron(schedule),
        enabled: this.enabled(d, s),
        phase2: !!d.phase2 && process.env.PHASE2 !== 'on',
        running: this.running.has(d.key),
        last: lastBy.get(d.key) ?? null,
        next: this.nextRun(this.cronOf(d, s), now),
      };
    });
  }

  /** 다음 예정 시각 (7일 안) */
  private nextRun(c: Cron, now: Date) {
    const base = Math.floor(now.getTime() / 60_000) * 60_000;
    for (let i = 1; i <= 7 * 24 * 60; i++) {
      const d = new Date(base + i * 60_000);
      const t = kstParts(d);
      const [mi, h, dd, mo, dw] = c.sets;
      if (
        mi.has(t.min) &&
        h.has(t.hour) &&
        dd.has(t.day) &&
        mo.has(t.month) &&
        dw.has(t.dow)
      )
        return t.slot;
    }
    return null;
  }

  runs(key?: string, limit = 50) {
    return this.prisma.routineRun.findMany({
      where: key ? { routineKey: key } : {},
      orderBy: { startedAt: 'desc' },
      take: Math.min(200, Math.max(1, limit)),
    });
  }

  async update(
    actor: AuthUser,
    key: string,
    d: { enabled?: boolean; schedule?: string | null },
  ) {
    const def = this.defs.get(key);
    if (!def) throw new NotFoundException('루틴을 찾을 수 없어요.');
    if (d.schedule) {
      try {
        parseCron(d.schedule);
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
    }
    const schedule =
      d.schedule === undefined ? undefined : d.schedule?.trim() || null;
    await this.prisma.routine.upsert({
      where: { key },
      create: {
        key,
        enabled: d.enabled ?? def.enabledByDefault !== false,
        schedule: schedule ?? null,
      },
      update: { enabled: d.enabled, schedule },
    });
    await this.audit.log({
      actor,
      action: 'routine.update',
      target: 'Routine',
      targetId: key,
      diff: d,
    });
    return (await this.list()).find((r) => r.key === key);
  }

  async runNow(actor: AuthUser, key: string) {
    const def = this.defs.get(key);
    if (!def) throw new NotFoundException('루틴을 찾을 수 없어요.');
    if (this.running.has(key))
      throw new BadRequestException('이미 실행 중이에요.');
    await this.audit.log({
      actor,
      action: 'routine.run',
      target: 'Routine',
      targetId: key,
    });
    if (def.phase2 && process.env.PHASE2 !== 'on')
      throw new BadRequestException(
        '2차 기능 루틴이에요. 서버 환경 변수 PHASE2=on 으로 켠 뒤 실행할 수 있어요.',
      );
    const r = await this.run(def, 'manual', kstParts(new Date()).slot);
    if (!r) throw new BadRequestException('이미 실행 중이에요.');
    return r;
  }
}
