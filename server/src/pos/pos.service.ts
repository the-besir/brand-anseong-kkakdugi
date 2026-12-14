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
import { KiwoomClient, KiwoomLoginError } from './kiwoom.client';
import { OkposClient, OkposLoginError, type OkposSite } from './okpos.client';

type Product = { name: string; qty: number; amount: number };

/** POS 종류와 상관없이 수집에 쓰는 모양 */
interface PosSource {
  vendor: 'okpos' | 'kiwoom';
  day(date: string): Promise<
    | {
        total: number;
        orders: number;
        guests: number;
        takeout: number;
        delivery: number;
      }
    | undefined
  >;
  hours(
    date: string,
  ): Promise<{ hour: number; amount: number; orders: number }[]>;
  products(date: string): Promise<Product[]>;
}

/**
 * 상품 이름으로 홀 · 점심 · 포장 · 배달을 나눈다. 기존 시트(대표AI_일별상세)와 같은 규칙.
 * 오케이포스 본점 12/10 · 11, 키움 4개 매장 12/11 ~ 13 값으로 맞춰 봤다.
 * - 배달: (배) · 배달      예) (배)쭈꾸미철판2인, 볶음밥(배달), 쿨피스[배달]
 * - 포장: (포) · 포장      예) 우동사리(포), 쭈꾸미포장(비조리)
 * - 점심: 점심 · (정) · (런) · 정식 · 런치   예) 점심특선, [점심]200 쭈꾸미, 쭈꾸미삼겹(정), (런)쭈꾸미정식
 * - 홀: 나머지
 * POS 의 포장 · 배달 채널 금액이 상품으로 센 값보다 크면 채널 값을 쓴다.
 */
export function splitChannels(
  day: { total: number; takeout: number; delivery: number },
  products: Product[],
) {
  const s = { lunch: 0, takeout: 0, delivery: 0 };
  for (const p of products) {
    if (/\(배\)|배달/.test(p.name)) s.delivery += p.amount;
    else if (/\(포\)|포장/.test(p.name)) s.takeout += p.amount;
    else if (/점심|\(정\)|\(런\)|정식|런치/.test(p.name)) s.lunch += p.amount;
  }
  const takeout = Math.max(s.takeout, day.takeout);
  const delivery = Math.max(s.delivery, day.delivery);
  return {
    lunch: s.lunch,
    takeout,
    delivery,
    hall: day.total - s.lunch - takeout - delivery,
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

/**
 * POS 매출 수집 (DESIGN.md 7.2 pos.daily · pos.live).
 * - 오케이포스: 매장마다 계정 (연동 kind okpos, scope 매장)
 * - 키움: 본사 회사 계정 하나 (연동 kind kiwoom_pos, config.companyCode) + 매장 코드 Store.posStoreId
 */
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
      for (const s of await this.collectable(true)) {
        await this.jobs.enqueue(
          'pos.live',
          { storeId: s.id },
          { dedupeKey: `pos.live:${s.id}:${slot}` },
        );
      }
    }
  }

  /**
   * 수집 대상: 운영 중이고 POS 가 오케이포스 · 키움인 매장.
   * 일정(scheduled)으로 돌 때는 로그인에 실패한 계정의 매장을 뺀다. 틀린 비밀번호로 계속 시도하면 계정이 잠길 수 있다.
   * 연동 화면에서 계정을 다시 저장하면 상태가 '확인 전'으로 돌아가 다시 돈다.
   */
  private async collectable(scheduled = false) {
    const stores = await this.prisma.store.findMany({
      where: { status: 'OPEN', posVendor: { in: ['okpos', 'kiwoom'] } },
    });
    if (!scheduled) return stores;
    const failed = await this.prisma.externalAccount.findMany({
      where: { kind: { in: ['okpos', 'kiwoom_pos'] }, status: 'login_failed' },
      select: { kind: true, scope: true },
    });
    const kiwoomFailed = failed.some((a) => a.kind === 'kiwoom_pos');
    const okposFailed = new Set(
      failed.filter((a) => a.kind === 'okpos').map((a) => a.scope),
    );
    return stores.filter((s) =>
      s.posVendor === 'kiwoom' ? !kiwoomFailed : !okposFailed.has(s.id),
    );
  }

  /**
   * 하루치 수집 작업을 만든다.
   * first: 일정(06시), retry: 일정(09시) 이미 수집된 매장은 건너뜀, manual: 본사가 손으로 (매번 새 작업)
   */
  async enqueueDaily(
    date: string,
    mode: 'first' | 'retry' | 'manual',
    storeId?: string,
    vendor?: 'okpos' | 'kiwoom',
  ) {
    const onlyMissing = mode === 'retry';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      throw new BadRequestException('날짜를 확인해 주세요.');
    const stores = (await this.collectable(mode !== 'manual')).filter(
      (s) =>
        (!storeId || s.id === storeId) && (!vendor || s.posVendor === vendor),
    );
    if (storeId && !stores.length)
      throw new BadRequestException(
        'POS(오케이포스 · 키움)가 연결된 운영 매장이 아니에요.',
      );
    const done = onlyMissing
      ? new Set(
          (
            await this.prisma.dailySales.findMany({
              where: {
                date: dbDate(date),
                source: { in: ['okpos', 'kiwoom'] },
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

  /** 연동 계정의 로그인 결과를 상태에 남긴다. 비밀번호가 틀린 건 다시 해도 같아서 재시도하지 않는다 */
  private async login(
    acct: { id: string; status: string },
    store: Store,
    run: () => Promise<void>,
    isLoginError: (e: unknown) => boolean,
  ) {
    try {
      await run();
    } catch (e) {
      const login = isLoginError(e);
      await this.prisma.externalAccount.update({
        where: { id: acct.id },
        data: {
          status: login ? 'login_failed' : acct.status,
          message: (e as Error).message,
          checkedAt: new Date(),
        },
      });
      if (login)
        throw new FatalJobError(`${store.name}: ${(e as Error).message}`);
      throw e;
    }
    await this.prisma.externalAccount.update({
      where: { id: acct.id },
      data: { status: 'connected', message: null, checkedAt: new Date() },
    });
  }

  /** 매장의 POS 에 로그인한 수집기 */
  private async source(store: Store): Promise<PosSource> {
    if (store.posVendor === 'okpos') {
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
      await this.login(
        acct,
        store,
        () => c.login(acct.username!, password),
        (e) => e instanceof OkposLoginError,
      );
      return {
        vendor: 'okpos',
        day: async (date) =>
          (await c.days(date, date)).find((d) => d.date === date),
        hours: (date) => c.hours(date),
        products: (date) => c.products(date),
      };
    }
    if (store.posVendor === 'kiwoom') {
      const code = store.posStoreId?.trim();
      if (!code) {
        throw new FatalJobError(
          `${store.name}: 매장 정보의 POS 매장 ID 에 키움 매장 코드(예: 0002)를 넣어 주세요.`,
        );
      }
      const acct = await this.prisma.externalAccount.findUnique({
        where: { kind_scope: { kind: 'kiwoom_pos', scope: 'hq' } },
      });
      const password = decryptField(acct?.secret);
      const company = (acct?.config as { companyCode?: string } | null)
        ?.companyCode;
      if (!acct?.username || !password || !company) {
        throw new FatalJobError(
          '연동 화면에 키움POS 계정(회사코드 · 아이디 · 비밀번호)이 없어요.',
        );
      }
      const c = new KiwoomClient();
      await this.login(
        acct,
        store,
        () => c.login(company, acct.username!, password),
        (e) => e instanceof KiwoomLoginError,
      );
      return {
        vendor: 'kiwoom',
        day: async (date) => {
          const d = (await c.days(code, date, date)).find(
            (x) => x.date === date,
          );
          return d && { ...d, takeout: 0 };
        },
        hours: (date) => c.hours(code, date),
        products: (date) => c.products(code, date),
      };
    }
    throw new FatalJobError(`${store.name}: 수집할 수 있는 POS 가 아니에요.`);
  }

  private async store(job: Job) {
    const { storeId } = job.params as { storeId: string };
    const s = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!s) throw new FatalJobError('매장을 찾을 수 없어요.');
    return s;
  }

  /** 하루치 확정: 일매출 · 시간대 매출 */
  private async runDaily(job: Job) {
    const store = await this.store(job);
    const { date } = job.params as { date: string };
    const pos = await this.source(store);
    const [day, hours, products] = await Promise.all([
      pos.day(date),
      pos.hours(date),
      pos.products(date),
    ]);
    if (!day) return { storeId: store.id, date, total: 0, note: '매출 없음' };
    const data = {
      total: day.total,
      ...splitChannels(day, products),
      orders: day.orders,
      guests: day.guests,
      source: pos.vendor,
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
    const pos = await this.source(store);
    const [day, products] = await Promise.all([
      pos.day(date),
      pos.products(date),
    ]);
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
