import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { dbDate, kstDate, ymdOf } from '../common/kst';
import { KakaoLocal, type KPlace } from '../geo/kakao-local';
import { GeoSearch } from '../geo/geo-search';
import { PrismaService } from '../prisma/prisma.service';
import {
  NEAR_QUERIES,
  NEAR_RADIUS,
  mergeNear,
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
    private readonly kakao: KakaoLocal,
    private readonly geo: GeoSearch,
  ) {}

  /** 매장마다 가장 최근 검색 결과 */
  async nearAll() {
    const rows = await this.prisma.competitorScan.findMany({
      distinct: ['storeId'],
      orderBy: [{ storeId: 'asc' }, { at: 'desc' }],
    });
    return {
      enabled: this.kakao.enabled,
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
   * 매장 반경 안 쭈꾸미 · 낙지 · 오징어 음식점을 카카오에서 찾아 저장한다.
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
      const [hit] = await this.geo.search(s.address);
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
    const lists: KPlace[][] = [];
    for (const q of NEAR_QUERIES)
      lists.push(await this.kakao.nearby(q, lat, lng, NEAR_RADIUS));
    const places = mergeNear(lists, NEAR_RADIUS);
    const r = await this.prisma.competitorScan.create({
      data: {
        storeId: s.id,
        radius: NEAR_RADIUS,
        scanned: lists.reduce((n, l) => n + l.length, 0),
        at: new Date(),
        places: places as unknown as Prisma.InputJsonValue,
      },
    });
    await this.audit.log({
      actor,
      action: 'comp.scan',
      target: 'Store',
      targetId: s.id,
      diff: { found: places.length },
    });
    return { storeId: s.id, radius: r.radius, at: r.at, places };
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
