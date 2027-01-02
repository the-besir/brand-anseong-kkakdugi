import { menuOf, NOT_MENU_GROUPS } from './menu-names';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Job, Prisma, Store } from '@prisma/client';
import { KIWOOM_SITE } from '@the-besir/shared';
import { decryptField } from '../common/crypto';
import { dbDate, kstDate } from '../common/kst';
import { FatalJobError, JobWorker } from '../jobs/job-worker';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { KiwoomClient, KiwoomLoginError } from './kiwoom.client';
import { OkposClient, OkposLoginError, type OkposSite } from './okpos.client';
import { summarizeReceipts, type ReceiptSummary } from './receipt-rules';

/** 예전처럼 서버가 POS 사이트에 바로 접속할지 (POS_VIA=server). 기본은 맥미니 수집기가 실제 브라우저로 */
export const posViaServer = () => process.env.POS_VIA === 'server';
/** 수집기가 맡는 POS 작업 */
export const POS_COLLECTOR_KINDS = [
  'pos.daily',
  'pos.live',
  'pos.receipts',
] as const;

type DayIn = {
  total: number;
  orders: number;
  guests: number;
  takeout: number;
  delivery: number;
};
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const n0 = (v: unknown) => Math.round(Number(v) || 0);
const asDay = (v: unknown): DayIn | undefined => {
  if (!v || typeof v !== 'object') return undefined;
  const d = v as Record<string, unknown>;
  return {
    total: n0(d.total),
    orders: n0(d.orders),
    guests: n0(d.guests),
    takeout: n0(d.takeout),
    delivery: n0(d.delivery),
  };
};
const asProducts = (v: unknown): Product[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const p = x as Record<string, unknown>;
    const name = str(p?.name).trim();
    return name ? [{ name, qty: n0(p.qty), amount: n0(p.amount) }] : [];
  });
const asHours = (v: unknown) =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const h = x as Record<string, unknown>;
    const hour = Number(h?.hour);
    return Number.isInteger(hour) && hour >= 0 && hour < 24
      ? [{ hour, amount: n0(h.amount), orders: n0(h.orders) }]
      : [];
  });
/** 수집기가 넘긴 영수증 { amounts, cards } → 집계 */
const asReceipts = (v: unknown): ReceiptSummary | null => {
  if (!v || typeof v !== 'object') return null;
  const r = v as { amounts?: unknown; cards?: unknown };
  if (!Array.isArray(r.amounts)) return null;
  const cards = Array.isArray(r.cards)
    ? (r.cards as Record<string, unknown>[]).map((c) => ({
        issuer: str(c?.issuer),
        flag: str(c?.flag),
      }))
    : null;
  return summarizeReceipts(r.amounts.map(n0), cards);
};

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
/**
 * POS 매출 수집 (DESIGN.md 7.2 pos.daily · pos.live).
 * - 오케이포스: 매장마다 계정 (연동 kind okpos, scope 매장)
 * - 키움: 매장 계정(연동 kind kiwoom_pos, scope 매장)이 있으면 그것, 없으면 본사 회사 계정 하나(scope hq).
 *   config.companyCode + 매장 코드(매장 계정의 config.storeCode, 없으면 Store.posStoreId)
 */
@Injectable()
export class PosService {
  private readonly logger = new Logger(PosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    worker: JobWorker,
    routines: RoutinesService,
  ) {
    // 기본은 맥미니 수집기가 받아 간다(collector.service). POS_VIA=server 면 예전처럼 서버가 바로 접속
    if (posViaServer()) {
      worker.register(
        'pos.daily',
        (job) => this.runDaily(job) as Promise<Prisma.InputJsonValue>,
      );
      worker.register('pos.live', (job) => this.runLive(job));
    }
    routines.define({
      key: 'pos.receipts',
      label: 'POS 영수증 채우기',
      desc: '최근 1년 중 영수증 집계(단가 분포 · 카드 유형)가 빠진 달을 맥미니 수집기에 맡긴다. 매일 수집은 일매출과 같이 한다',
      schedule: '0 5 * * 1',
      run: async () => {
        const jobs = await this.enqueueReceipts();
        return { jobs, status: jobs ? 'ok' : 'skipped' };
      },
    });
    routines.define({
      key: 'pos.daily',
      label: 'POS 일매출 수집',
      desc: '어제 매출을 오케이포스 · 키움에서 가져온다. 06시에 전 매장, 09시에 빠진 매장만 다시. 최근 7일 중 빠진 날도 같이 채운다. 휴무일은 건너뛴다',
      schedule: '0 6,9 * * *',
      run: async (c) => {
        const date = yesterday(kstDate());
        const mode = c.trigger === 'cron' && c.hour === 6 ? 'first' : 'retry';
        const jobs = await this.enqueueDaily(date, mode);
        // 맥미니가 꺼져 있었거나 계정을 늦게 넣어 빠진 날: 그 전 6일 중 매출이 없는 날만
        let back = 0;
        let d = date;
        for (let i = 0; i < 6; i++) {
          d = yesterday(d);
          back += (await this.enqueueDaily(d, 'backfill')).length;
        }
        return {
          date,
          mode,
          jobs: jobs.length,
          backfill: back,
          status: jobs.length + back ? 'ok' : 'skipped',
        };
      },
    });
    routines.define({
      key: 'pos.live',
      label: 'POS 실시간 매출',
      desc: '오늘 매출을 20분마다 가져온다 (대시보드 실시간 카드)',
      schedule: '*/20 8-23 * * *',
      run: async (c) => {
        let n = 0;
        // 키움 · 오케이포스 모두. 오케이포스는 수집기가 일별종합이 비면 영수증별 · 상품별로 오늘 결제를 모은다
        for (const st of await this.collectable(true)) {
          await this.jobs.enqueue(
            'pos.live',
            { storeId: st.id },
            { dedupeKey: `pos.live:${st.id}:${c.slot}`, routineRunId: c.runId },
          );
          n++;
        }
        return {
          jobs: n,
          status: n ? 'ok' : 'skipped',
          ...(n ? {} : { reason: await this.whyNone() }),
        };
      },
    });
  }

  /** 수집할 매장이 없을 때 이유 (루틴 화면에 보이게): 매장 상태 · POS 종류 · 로그인 실패 계정 */
  private async whyNone() {
    const stores = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' } },
      select: { status: true, posVendor: true },
    });
    const count = (xs: string[]) =>
      Object.entries(
        xs.reduce<Record<string, number>>((m, k) => {
          m[k] = (m[k] ?? 0) + 1;
          return m;
        }, {}),
      )
        .map(([k, v]) => `${k} ${v}`)
        .join(', ');
    const accts = await this.prisma.externalAccount.findMany({
      where: { kind: { in: ['okpos', 'kiwoom_pos'] } },
      select: { kind: true, status: true },
    });
    return [
      `매장 ${count(stores.map((s) => s.status))}`,
      `운영 매장 POS ${count(stores.filter((s) => s.status === 'OPEN').map((s) => s.posVendor || '없음')) || '없음'}`,
      `POS 계정 ${count(accts.map((a) => `${a.kind} ${a.status}`)) || '없음'}`,
    ].join(' / ');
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
    const kwFailed = new Set(
      failed.filter((a) => a.kind === 'kiwoom_pos').map((a) => a.scope),
    );
    const okposFailed = new Set(
      failed.filter((a) => a.kind === 'okpos').map((a) => a.scope),
    );
    // 키움: 매장 계정이 있는 매장은 그 계정, 없으면 본사 계정의 상태로
    const kwOwn = new Set(
      (
        await this.prisma.externalAccount.findMany({
          where: { kind: 'kiwoom_pos', scope: { not: 'hq' } },
          select: { scope: true },
        })
      ).map((a) => a.scope),
    );
    return stores.filter((s) =>
      s.posVendor === 'kiwoom'
        ? !kwFailed.has(kwOwn.has(s.id) ? s.id : 'hq')
        : !okposFailed.has(s.id),
    );
  }

  /**
   * 하루치 수집 작업을 만든다.
   * first: 일정(06시), retry: 일정(09시) 이미 수집된 매장은 건너뜀, manual: 본사가 손으로 (매번 새 작업)
   */
  async enqueueDaily(
    date: string,
    mode: 'first' | 'retry' | 'backfill' | 'manual',
    storeId?: string,
    vendor?: 'okpos' | 'kiwoom',
  ) {
    const onlyMissing = mode === 'retry' || mode === 'backfill';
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
            : {
                // 빈 날 채우기는 하루 한 번씩 다시 시도한다 (예전에 실패한 작업 키에 막히지 않게)
                dedupeKey: `pos.daily:${s.id}:${date}:${mode === 'backfill' ? `back:${kstDate()}` : mode}`,
              },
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

  /** 매장의 POS 계정 (비밀번호는 풀어서). 없으면 다시 해도 소용없는 실패 */
  private async account(store: Store) {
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
      return {
        vendor: 'okpos' as const,
        acct,
        username: acct.username,
        password,
        site,
      };
    }
    if (store.posVendor === 'kiwoom') {
      const acct = await this.kiwoomAcct(store.id);
      const cfg = (acct?.config ?? null) as {
        companyCode?: string;
        storeCode?: string;
        site?: string;
      } | null;
      const storeCode = (cfg?.storeCode || store.posStoreId || '').trim();
      if (!storeCode) {
        throw new FatalJobError(
          `${store.name}: 연동 화면 키움POS 매장 계정의 매장코드나 매장 정보의 POS 매장 ID 에 키움 매장 코드(예: 0002)를 넣어 주세요.`,
        );
      }
      const password = decryptField(acct?.secret);
      const companyCode = cfg?.companyCode;
      if (!acct?.username || !password || !companyCode) {
        throw new FatalJobError(
          `${store.name}: 연동 화면에 키움POS 계정(회사코드 · 아이디 · 비밀번호)이 없어요. 매장 계정이나 본사 계정을 넣어 주세요.`,
        );
      }
      return {
        vendor: 'kiwoom' as const,
        acct,
        username: acct.username,
        password,
        companyCode,
        storeCode,
        site: cfg?.site || KIWOOM_SITE,
      };
    }
    throw new FatalJobError(`${store.name}: 수집할 수 있는 POS 가 아니에요.`);
  }

  // ───────── 맥미니 수집기 (collector.service 가 부른다)

  /** 수집기에 넘겨줄 때만 계정을 붙인다 (작업에는 비밀번호를 저장하지 않는다) */
  async collectorParams(params: Record<string, unknown>) {
    const store = await this.storeById(str(params.storeId));
    const a = await this.account(store);
    return {
      ...params,
      vendor: a.vendor,
      username: a.username,
      password: a.password,
      ...(a.vendor === 'okpos'
        ? { site: a.site }
        : { companyCode: a.companyCode, storeCode: a.storeCode, site: a.site }),
    };
  }

  /** 수집기가 돌려준 결과 저장 */
  async saveCollected(
    kind: string,
    params: Record<string, unknown>,
    r: Record<string, unknown>,
  ) {
    const store = await this.storeById(str(params.storeId));
    const vendor = store.posVendor === 'kiwoom' ? 'kiwoom' : 'okpos';
    let out: Record<string, unknown>;
    if (kind === 'pos.daily') {
      const date = str(params.date);
      out = await this.saveDay(
        store,
        date,
        vendor,
        asDay(r.day),
        asHours(r.hours),
        asProducts(r.products),
      );
      const rc = asReceipts(r.receipts);
      if (rc) await this.saveReceipts(store.id, date, vendor, rc);
      out.receipts = rc?.receipts ?? null;
    } else if (kind === 'pos.live') {
      const day = asDay(r.day);
      // 오늘 매출을 못 얻었으면(오케이포스 마감 전 등) 이전 값을 0 으로 덮지 않는다
      out = day
        ? await this.saveLive(store, day, asProducts(r.products))
        : { storeId: store.id, skipped: true, why: r.tries ?? null };
      if (r.source) out.source = r.source;
    } else if (kind === 'pos.receipts') {
      let days = 0;
      for (const d of Array.isArray(r.days)
        ? (r.days as Record<string, unknown>[])
        : []) {
        const date = str(d?.date);
        const rc = asReceipts(d);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !rc) continue;
        await this.saveReceipts(store.id, date, vendor, rc);
        days++;
      }
      out = { storeId: store.id, days };
    } else throw new Error(`모르는 POS 작업 ${kind}`);
    await this.markAccount(store, 'connected', null);
    return out;
  }

  /** 수집기가 로그인에 실패했다고 알려 오면 그 계정을 '로그인 실패'로 (정해진 수집에서 빠진다) */
  async collectorLoginFailed(params: Record<string, unknown>, message: string) {
    const store = await this.prisma.store.findUnique({
      where: { id: str(params.storeId) },
    });
    if (store) await this.markAccount(store, 'login_failed', message);
  }

  private async markAccount(
    store: Store,
    status: 'connected' | 'login_failed',
    message: string | null,
  ) {
    const where =
      store.posVendor === 'kiwoom'
        ? {
            kind: 'kiwoom_pos',
            scope: (await this.kiwoomAcct(store.id))?.scope ?? 'hq',
          }
        : { kind: 'okpos', scope: store.id };
    await this.prisma.externalAccount.updateMany({
      where,
      data: { status, message, checkedAt: new Date() },
    });
  }

  /** 키움 계정: 매장 계정이 있으면 그것, 없으면 본사 계정 */
  private async kiwoomAcct(storeId: string) {
    const own = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: 'kiwoom_pos', scope: storeId } },
    });
    return (
      own ??
      this.prisma.externalAccount.findUnique({
        where: { kind_scope: { kind: 'kiwoom_pos', scope: 'hq' } },
      })
    );
  }

  private async storeById(id: string) {
    const s = await this.prisma.store.findUnique({ where: { id } });
    if (!s) throw new FatalJobError('매장을 찾을 수 없어요.');
    return s;
  }

  private async saveReceipts(
    storeId: string,
    date: string,
    source: string,
    rc: ReceiptSummary,
  ) {
    const data = {
      receipts: rc.receipts,
      amount: rc.amount,
      buckets: rc.buckets,
      cards: rc.cards ?? undefined,
      source,
      collectedAt: new Date(),
    };
    await this.prisma.receiptDaily.upsert({
      where: { storeId_date: { storeId, date: dbDate(date) } },
      create: { storeId, date: dbDate(date), ...data },
      update: data,
    });
  }

  /**
   * 최근 1년 중 영수증 집계가 빠진 달을 매장마다 작업으로 만든다 (매장 · 달 하나에 작업 하나).
   * 매출(DailySales)이 있는 날만 센다. 한 번에 120개까지.
   */
  async enqueueReceipts(storeId?: string) {
    const today = kstDate();
    const from = new Date(dbDate(today).getTime() - 365 * 86_400_000);
    const stores = (await this.collectable(true)).filter(
      (s) => !storeId || s.id === storeId,
    );
    const ids = stores.map((s) => s.id);
    const [sales, have] = await Promise.all([
      this.prisma.dailySales.findMany({
        where: { storeId: { in: ids }, date: { gte: from }, total: { gt: 0 } },
        select: { storeId: true, date: true },
      }),
      this.prisma.receiptDaily.findMany({
        where: { storeId: { in: ids }, date: { gte: from } },
        select: { storeId: true, date: true },
      }),
    ]);
    const got = new Set(
      have.map((h) => `${h.storeId}:${h.date.toISOString().slice(0, 10)}`),
    );
    const months = new Map<string, Set<string>>();
    for (const d of sales) {
      const ymd = d.date.toISOString().slice(0, 10);
      if (ymd >= today || got.has(`${d.storeId}:${ymd}`)) continue;
      const set = months.get(d.storeId) ?? new Set<string>();
      set.add(ymd.slice(0, 7));
      months.set(d.storeId, set);
    }
    let n = 0;
    for (const [sid, yms] of months)
      for (const ym of [...yms].sort().reverse()) {
        if (n >= 120) break;
        const [y, m] = ym.split('-').map(Number);
        const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
        const to = last < today ? last : yesterday(today);
        await this.jobs.enqueue(
          'pos.receipts',
          { storeId: sid, from: `${ym}-01`, to },
          { dedupeKey: `pos.receipts:${sid}:${ym}`, priority: 9 },
        );
        n++;
      }
    return n;
  }

  /** 매장의 POS 에 로그인한 수집기 (POS_VIA=server 일 때) */
  private async source(store: Store): Promise<PosSource> {
    const a = await this.account(store);
    if (a.vendor === 'okpos') {
      const c = new OkposClient(a.site);
      await this.login(
        a.acct,
        store,
        () => c.login(a.username, a.password),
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
    const c = new KiwoomClient(a.site);
    await this.login(
      a.acct,
      store,
      () => c.login(a.companyCode, a.username, a.password),
      (e) => e instanceof KiwoomLoginError,
    );
    const code = a.storeCode;
    return {
      vendor: 'kiwoom',
      day: async (date) => {
        const d = (await c.days(code, date, date)).find((x) => x.date === date);
        return d && { ...d, takeout: 0 };
      },
      hours: (date) => c.hours(code, date),
      products: (date) => c.products(code, date),
    };
  }

  private async store(job: Job) {
    const { storeId } = job.params as { storeId: string };
    const s = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!s) throw new FatalJobError('매장을 찾을 수 없어요.');
    return s;
  }

  /** 하루치 확정: 일매출 · 시간대 매출 (POS_VIA=server) */
  private async runDaily(job: Job) {
    const store = await this.store(job);
    const { date } = job.params as { date: string };
    const pos = await this.source(store);
    const [day, hours, products] = await Promise.all([
      pos.day(date),
      pos.hours(date),
      pos.products(date),
    ]);
    return this.saveDay(store, date, pos.vendor, day, hours, products);
  }

  private async saveDay(
    store: Store,
    date: string,
    vendor: 'okpos' | 'kiwoom',
    day: DayIn | undefined,
    hours: { hour: number; amount: number; orders: number }[],
    products: Product[],
  ): Promise<Record<string, unknown>> {
    if (!day || (!day.total && !day.orders))
      return { storeId: store.id, date, total: 0, note: '매출 없음' };
    const data = {
      total: day.total,
      ...splitChannels(day, products),
      orders: day.orders,
      guests: day.guests,
      source: vendor,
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

  /** 오늘 실시간 (POS_VIA=server) */
  private async runLive(job: Job) {
    const store = await this.store(job);
    const date = kstDate();
    const pos = await this.source(store);
    const [day, products] = await Promise.all([
      pos.day(date),
      pos.products(date),
    ]);
    return this.saveLive(store, day, products);
  }

  /** 오늘 실시간: 매장당 한 줄을 덮어쓴다 */
  private async saveLive(
    store: Store,
    day: DayIn | undefined,
    products: Product[],
  ) {
    const date = kstDate();
    const ch = day
      ? splitChannels(day, products)
      : { hall: 0, lunch: 0, takeout: 0, delivery: 0 };
    // POS 이름("[점심]250 쭈삼겹")을 표준 메뉴로 묶고, 배달료 · 0원 옵션 · 리뷰 이벤트는 뺀다 (화면이 주류 · 음료를 거르므로 넉넉히 8개)
    const by = new Map<string, [string, number, number]>();
    for (const p of products) {
      if (p.amount <= 0) continue;
      const m = menuOf(p.name);
      if (NOT_MENU_GROUPS.includes(m.group)) continue;
      const cur = by.get(m.name) ?? [m.name, 0, 0];
      cur[1] += p.qty;
      cur[2] += p.amount;
      by.set(m.name, cur);
    }
    const topMenus = [...by.values()].sort((a, b) => b[2] - a[2]).slice(0, 8);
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
    // 오늘 시간대 매출용 누적값 (매출을 못 얻은 때는 남기지 않는다). 3일 지난 기록은 지운다
    if (day)
      await this.prisma.$transaction([
        this.prisma.liveSalesSnap.create({
          data: {
            storeId: store.id,
            at: data.at,
            date: data.date,
            total: data.total,
            orders: data.orders,
          },
        }),
        this.prisma.liveSalesSnap.deleteMany({
          where: {
            date: { lt: new Date(dbDate(date).getTime() - 3 * 86_400_000) },
          },
        }),
      ]);
    return { storeId: store.id, date, total: data.total };
  }
}
