import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { CollectorService } from '../collector/collector.service';
import { GeoSearch } from '../geo/geo-search';
import { OB_CAT, obCover } from '../geo/openub-rules';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  NEAR_MAX_BUILDINGS,
  NEAR_RADIUS,
  NEAR_RE,
  shareOf,
  type NearPlace,
} from './comp-rules';
import type { DlvRatingDto } from './comp.dto';

const DAY = 86_400_000;

/** Store.profile.dlvRating */
export interface DlvRating {
  baemin: number | null;
  coupang: number | null;
  at: string;
}

const profileOf = (p: Prisma.JsonValue | null) =>
  p && typeof p === 'object' && !Array.isArray(p)
    ? (p as Record<string, unknown>)
    : {};

/** 경쟁 · 배달 (기존 본사앱 viewComp: 주변 경쟁점 · 배달) */
@Injectable()
export class CompService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly geo: GeoSearch,
    private readonly jobs: JobsService,
    private readonly collector: CollectorService,
  ) {}

  /** 매장마다 가장 최근 검색 결과 */
  async nearAll() {
    const rows = await this.prisma.competitorScan.findMany({
      distinct: ['storeId'],
      orderBy: [{ storeId: 'asc' }, { at: 'desc' }],
    });
    return {
      enabled: true,
      radius: NEAR_RADIUS,
      scans: rows.map((r) => ({
        storeId: r.storeId,
        radius: r.radius,
        at: r.at,
        places: r.places as unknown as NearPlace[],
      })),
    };
  }

  /**
   * 매장 반경 800m 안 쭈꾸미 · 낙지 · 오징어 가게를 오픈업에서 찾는다 (기존 본사앱 compScan).
   * 맥미니 수집기(openub.comp, 모든 브랜드 공용 오픈업 계정)에 맡기고, 맥미니가 꺼졌거나 로그인이 풀렸으면
   * 서버가 로그인 없이 직접 찾는다(OpenubDirect). 가게 이름 · 건물 월매출은 로그인 없이도 나온다.
   * 결과는 수집기가 끝내면 CollectorService 가 CompetitorScan 으로 저장한다. 화면은 jobId 로 진행을 묻는다.
   * 매장 좌표가 없으면 주소로 좌표를 찾아 매장에도 넣어 둔다.
   */
  async scan(actor: AuthUser, storeId: string) {
    const s = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
    let { lat, lng } = s;
    if (lat == null || lng == null) {
      if (!s.address)
        throw new BadRequestException(
          `${s.name}: 주소가 없어서 찾을 수 없어요. 매장 메뉴에서 주소를 넣어 주세요.`,
        );
      // 주소로 안 나오면(네이버 지역 검색은 가게 이름에 강하다) 상세 주소를 떼고, 그래도 없으면 '안성깍두기 매장명'
      const base = s.address
        .replace(/\s*[(,].*$/, '')
        .replace(/\s+\d+층.*$/, '');
      let hit: { lat: number; lng: number } | undefined;
      for (const q of [...new Set([s.address, base, `안성깍두기 ${s.name}`])]) {
        [hit] = await this.geo.search(q);
        if (hit) break;
      }
      if (!hit)
        throw new BadRequestException(
          `${s.name}: 주소(${s.address})로 위치를 찾지 못했어요.`,
        );
      ({ lat, lng } = hit);
      await this.prisma.store.update({
        where: { id: s.id },
        data: { lat, lng },
      });
    }
    // 같은 매장을 찾는 중이면 그 작업을 이어서 본다
    const cur = await this.prisma.job.findFirst({
      where: {
        kind: 'openub.comp',
        status: { in: ['QUEUED', 'LEASED', 'RUNNING'] },
        params: { path: ['storeId'], equals: s.id },
      },
    });
    if (cur) return { jobId: cur.id };
    const params = {
      storeId: s.id,
      lat,
      lng,
      radius: NEAR_RADIUS,
      toks: obCover(lat, lng, NEAR_RADIUS),
      cat: OB_CAT,
      re: NEAR_RE,
      max: NEAR_MAX_BUILDINGS,
    };
    // 맥미니가 꺼졌거나 오픈업 로그인이 풀렸으면 서버가 로그인 없이 바로 찾는다
    const j = (await this.collector.openubViaCollector())
      ? await this.jobs.enqueue('openub.comp', params, {
          maxAttempts: 1,
          priority: 0,
        })
      : await this.collector.startOpenubDirect('openub.comp', params);
    await this.audit.log({
      actor,
      action: 'comp.scan',
      target: 'Store',
      targetId: s.id,
      diff: { jobId: j.id },
    });
    return { jobId: j.id };
  }

  /** 경쟁점 찾기 진행 상황 (화면이 몇 초마다 묻는다). 끝나면 result = { storeId, radius, at, places } */
  async scanStatus(jobId: string) {
    const j = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!j || j.kind !== 'openub.comp')
      throw new NotFoundException('경쟁점 찾기 요청을 찾지 못했어요.');
    return { status: j.status, error: j.error, result: j.result };
  }

  /** 최근 30일(어제까지) 배달 · 포장 매출과 이전 30일 배달 비중, 배달앱 평점 */
  async dlv() {
    const today = dbDate(kstDate()).getTime();
    const d = (n: number) => new Date(today - n * DAY);
    const sum = (gte: Date, lte: Date) =>
      this.prisma.dailySales.groupBy({
        by: ['storeId'],
        where: { date: { gte, lte }, delivery: { not: null } },
        _sum: { total: true, delivery: true, takeout: true },
        _count: { _all: true },
      });
    const [cur, prev, stores] = await Promise.all([
      sum(d(30), d(1)),
      sum(d(60), d(31)),
      this.prisma.store.findMany({ select: { id: true, profile: true } }),
    ]);
    const prevBy = new Map(prev.map((r) => [r.storeId, r]));
    const curBy = new Map(cur.map((r) => [r.storeId, r]));
    return {
      from: ymdOf(d(30)),
      to: ymdOf(d(1)),
      rows: stores.map((s) => {
        const c = curBy.get(s.id);
        const p = prevBy.get(s.id);
        const rating = (profileOf(s.profile).dlvRating ??
          null) as DlvRating | null;
        return {
          storeId: s.id,
          days: c?._count._all ?? 0,
          total: c?._sum.total ?? 0,
          delivery: c?._sum.delivery ?? 0,
          takeout: c?._sum.takeout ?? 0,
          share: c ? shareOf(c._sum.delivery ?? 0, c._sum.total ?? 0) : null,
          prevShare: p
            ? shareOf(p._sum.delivery ?? 0, p._sum.total ?? 0)
            : null,
          rating,
        };
      }),
    };
  }

  /** 배민 · 쿠팡이츠 평점 직접 입력 (사장님 앱에서만 정확히 보여서) */
  async setRating(actor: AuthUser, storeId: string, d: DlvRatingDto) {
    const s = await this.prisma.store.findUnique({ where: { id: storeId } });
    if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
    const prof = profileOf(s.profile);
    const before = (prof.dlvRating ?? null) as DlvRating | null;
    const rating: DlvRating = {
      baemin: d.baemin !== undefined ? d.baemin : (before?.baemin ?? null),
      coupang: d.coupang !== undefined ? d.coupang : (before?.coupang ?? null),
      at: kstDate(),
    };
    await this.prisma.store.update({
      where: { id: s.id },
      data: {
        profile: {
          ...prof,
          dlvRating: rating,
        } as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.log({
      actor,
      action: 'comp.rating',
      target: 'Store',
      targetId: s.id,
      diff: { before, after: rating } as unknown as Prisma.InputJsonValue,
    });
    return rating;
  }
}
