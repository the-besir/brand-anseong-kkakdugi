import {
  BadRequestException,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import type { Job, Store } from '@prisma/client';
import { decryptField } from '../common/crypto';
import { dbDate, kstDate } from '../common/kst';
import { FatalJobError, JobWorker } from '../jobs/job-worker';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  OkposClient,
  OkposLoginError,
  type OkposProduct,
  type OkposSite,
} from './okpos.client';

/**
 * 홀 · 점심 · 포장 · 배달 나누기. 기존 시트(대표AI_일별상세)와 같은 규칙 (2026-12-10 · 11 본점 값으로 맞춰 봄)
 * - 점심 = '점심' 이 들어간 상품 (점심특선)
 * - 포장 = '포장' 이 들어간 상품 (쭈꾸미포장(비조리)). POS 포장 채널 금액이 더 크면 그 값
 * - 배달 = POS 배달 채널
 * - 홀 = 나머지
 */
export function splitChannels(
  day: { total: number; takeout: number; delivery: number },
  products: OkposProduct[],
) {
  const sum = (re: RegExp) =>
    products.filter((p) => re.test(p.name)).reduce((s, p) => s + p.amount, 0);
  const lunch = sum(/점심/);
  const takeout = Math.max(sum(/포장/), day.takeout);
  const delivery = day.delivery;
  return {
    lunch,
    takeout,
    delivery,
    hall: day.total - lunch - takeout - delivery,
  };
}

const yesterday = (ymd: string) => {
  const d = dbDate(ymd);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

/** KST 시 */
const kstHour = () =>
  Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Seoul',
      hour: 'numeric',
      hour12: false,
    }).format(new Date()),
  ) % 24;

/** POS 매출 수집 (DESIGN.md 7.2 pos.daily · pos.live). 지금은 오케이포스만. 키움은 분석 후 붙인다 */
@Injectable()
export class PosService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(PosService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    worker: JobWorker,
  ) {
    worker.register('pos.daily', (job) => this.runDaily(job));
    worker.register('pos.live', (job) => this.runLive(job));
  }

  /**
   * 일정. 루틴 엔진(8장)이 생기기 전까지 여기서 작업을 만든다. 같은 시각 작업은 dedupeKey 로 한 번만 생긴다.
   * - 06시 전일 확정, 09시 빠진 매장 재시도
   * - 08~23시 20분 단위로 오늘 실시간
   * 1분마다 확인하고, 같은 시간 칸의 작업은 dedupeKey 로 한 번만 생긴다
   * 작업을 처리하는 프로세스(JOB_WORKER 가 off 가 아닌 곳)에서만 돈다. POS_SCHEDULE=off 로 끌 수 있다
   */
  onApplicationBootstrap() {
    if (process.env.JOB_WORKER === 'off' || process.env.POS_SCHEDULE === 'off')
      return;
    this.timer = setInterval(
      () => void this.tick().catch((e: Error) => this.logger.warn(e.message)),
      60_000,
    );
  }

  onApplicationShutdown() {
    clearInterval(this.timer);
  }

  private async tick() {
    const now = new Date();
    const today = kstDate(now);
    const hour = kstHour();
    const min = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Seoul',
        minute: 'numeric',
      }).format(now),
    );
    if (hour === 6) await this.enqueueDaily(yesterday(today), 'first');
    if (hour === 9) await this.enqueueDaily(yesterday(today), 'retry');
    if (hour >= 8) {
      const slot = `${today}T${hour}:${Math.floor(min / 20)}`;
      for (const s of await this.collectable()) {
        await this.jobs.enqueue(
          'pos.live',
          { storeId: s.id },
          { dedupeKey: `pos.live:${s.id}:${slot}` },
        );
      }
    }
  }

  /** 수집 대상: 운영 중이고 POS 가 오케이포스인 매장 */
  private collectable() {
    return this.prisma.store.findMany({
      where: { status: 'OPEN', posVendor: 'okpos' },
    });
  }

  /**
   * 하루치 수집 작업을 만든다.
   * first: 일정(06시), retry: 일정(09시) 이미 수집된 매장은 건너뜀, manual: 본사가 손으로 (매번 새 작업)
   */
  async enqueueDaily(
    date: string,
    mode: 'first' | 'retry' | 'manual',
    storeId?: string,
  ) {
    const onlyMissing = mode === 'retry';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      throw new BadRequestException('날짜를 확인해 주세요.');
    const stores = (await this.collectable()).filter(
      (s) => !storeId || s.id === storeId,
    );
    if (storeId && !stores.length)
      throw new BadRequestException(
        '오케이포스로 연결된 운영 매장이 아니에요.',
      );
    const done = onlyMissing
      ? new Set(
          (
            await this.prisma.dailySales.findMany({
              where: {
                date: dbDate(date),
                source: 'okpos',
                storeId: { in: stores.map((s) => s.id) },
              },
              select: { storeId: true },
            })
          ).map((d) => d.storeId),
        )
      : new Set<string>();
    const jobs: Job[] = [];
    for (const s of stores) {
      if (done.has(s.id)) continue;
      // 휴무일은 건너뛴다 (closedDays: 0=일 … 6=토)
      if (s.closedDays.includes(dbDate(date).getUTCDay())) continue;
      jobs.push(
        await this.jobs.enqueue(
          'pos.daily',
          { storeId: s.id, date },
          mode === 'manual'
            ? {}
            : { dedupeKey: `pos.daily:${s.id}:${date}:${mode}` },
        ),
      );
    }
    return jobs.map((j) => ({
      id: j.id,
      storeId: (j.params as { storeId: string }).storeId,
    }));
  }

  /** 매장의 오케이포스 계정으로 로그인한 클라이언트 */
  private async client(store: Store) {
    const acct = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: 'okpos', scope: store.id } },
    });
    const password = decryptField(acct?.secret);
    const site = (acct?.config as { site?: OkposSite } | null)?.site;
    if (!acct?.username || !password || !site) {
      throw new FatalJobError(
        `${store.name}: 연동 화면에 오케이포스 계정(아이디 · 비밀번호 · 접속 사이트)이 없어요.`,
      );
    }
    const c = new OkposClient(site);
    try {
      await c.login(acct.username, password);
    } catch (e) {
      const login = e instanceof OkposLoginError;
      await this.prisma.externalAccount.update({
        where: { id: acct.id },
        data: {
          status: login ? 'login_failed' : acct.status,
          message: (e as Error).message,
          checkedAt: new Date(),
        },
      });
      // 비밀번호가 틀린 건 다시 해도 같다
      if (login) throw new FatalJobError(`${store.name}: ${e.message}`);
      throw e;
    }
    await this.prisma.externalAccount.update({
      where: { id: acct.id },
      data: { status: 'connected', message: null, checkedAt: new Date() },
    });
    return c;
  }

  private async store(job: Job) {
    const { storeId } = job.params as { storeId: string };
    const s = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!s) throw new FatalJobError('매장을 찾을 수 없어요.');
    if (s.posVendor !== 'okpos')
      throw new FatalJobError(`${s.name}: POS 가 오케이포스가 아니에요.`);
    return s;
  }

  /** 하루치 확정: 일매출 · 시간대 매출 */
  private async runDaily(job: Job) {
    const store = await this.store(job);
    const { date } = job.params as { date: string };
    const c = await this.client(store);
    const [days, hours, products] = await Promise.all([
      c.days(date, date),
      c.hours(date),
      c.products(date),
    ]);
    const day = days.find((d) => d.date === date);
    if (!day) return { storeId: store.id, date, total: 0, note: '매출 없음' };
    const ch = splitChannels(day, products);
    const data = {
      total: day.total,
      ...ch,
      orders: day.orders,
      guests: day.guests,
      source: 'okpos',
      collectedAt: new Date(),
    };
    await this.prisma.$transaction([
      this.prisma.dailySales.upsert({
        where: { storeId_date: { storeId: store.id, date: dbDate(date) } },
        create: { storeId: store.id, date: dbDate(date), ...data },
        update: data,
      }),
      this.prisma.hourlySales.deleteMany({
        where: { storeId: store.id, date: dbDate(date) },
      }),
      this.prisma.hourlySales.createMany({
        data: hours.map((h) => ({
          storeId: store.id,
          date: dbDate(date),
          ...h,
        })),
      }),
    ]);
    return { storeId: store.id, date, total: day.total, hours: hours.length };
  }

  /** 오늘 실시간: 매장당 한 줄을 덮어쓴다 */
  private async runLive(job: Job) {
    const store = await this.store(job);
    const date = kstDate();
    const c = await this.client(store);
    const [days, products] = await Promise.all([
      c.days(date, date),
      c.products(date),
    ]);
    const day = days.find((d) => d.date === date);
    const ch = day
      ? splitChannels(day, products)
      : { hall: 0, lunch: 0, takeout: 0, delivery: 0 };
    const topMenus = products
      .filter((p) => p.amount > 0)
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5)
      .map((p) => [p.name, p.qty, p.amount]);
    const data = {
      date: dbDate(date),
      at: new Date(),
      total: day?.total ?? 0,
      orders: day?.orders ?? 0,
      guests: day?.guests ?? null,
      ...ch,
      topMenus,
    };
    await this.prisma.liveSales.upsert({
      where: { storeId: store.id },
      create: { storeId: store.id, ...data },
      update: data,
    });
    return { storeId: store.id, date, total: data.total };
  }
}
