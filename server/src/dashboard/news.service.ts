import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { kstDate } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import {
  NEWS_TOPICS,
  pickFestivals,
  pickNews,
  serviceKeyParam,
  type FestivalItem,
  type NaverNewsItem,
  type NewsItem,
  type TourFestival,
} from './news-rules';

export interface Part<T> {
  ok: boolean;
  /** 못 가져온 이유 (키 없음 · 오류) */
  reason?: string;
  items: T[];
}

const NEWS_TTL = 60 * 60_000;
/**
 * 네이버 검색 API 제한(2027-01-25~): display 최대 20, start 최대 181, sort=date 없음.
 * 정확도순이라 한 쪽만 받으면 최근 기사가 모자랄 수 있어 세 쪽(60건)을 받아 날짜로 다시 거른다.
 * 주제 2개 × 3쪽 × 하루 24번 = 144건/일 (한도 5,000건/일, 초당 20건)
 */
const NEWS_DISPLAY = 20;
const NEWS_PAGES = 3;
const FEST_TTL = 6 * 60 * 60_000;

/**
 * 브리핑의 뉴스 · 축제.
 * - 뉴스: 네이버 뉴스 검색. NAVER_HUB_CLIENT_ID · SECRET(NAVER API HUB) 먼저, 없으면 NAVER_SEARCH_CLIENT_ID · SECRET
 * - 축제: 한국관광공사 TourAPI 행사 정보(KorService2 searchFestival2). TOUR_API_KEY (공공데이터포털 '한국관광공사_국문 관광정보 서비스' 인증키)
 * 바깥 호출이라 메모리에 잠깐 담아 둔다(뉴스 1시간, 축제 6시간). 실패해도 화면은 이유만 보여 준다.
 */
@Injectable()
export class NewsService {
  private readonly logger = new Logger(NewsService.name);
  private newsCache?: { at: number; v: Part<NewsItem> };
  private festCache?: { at: number; day: string; v: Part<FestivalItem> };

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private env(k: string) {
    return this.config.get<string>(k)?.trim() || null;
  }

  async all() {
    // 축제는 지금 꺼 둔다(2026-12-16 결정). 다시 켜려면 아래 주석을 풀고 그 아래 두 줄을 지운다
    // const [news, festivals] = await Promise.all([this.news(), this.festivals()]);
    const news = await this.news();
    const festivals: Part<FestivalItem> = {
      ok: false,
      reason: 'off',
      items: [],
    };
    return { news, festivals };
  }

  async news(): Promise<Part<NewsItem>> {
    if (this.newsCache && Date.now() - this.newsCache.at < NEWS_TTL)
      return this.newsCache.v;
    const hubId = this.env('NAVER_HUB_CLIENT_ID');
    const hubKey = this.env('NAVER_HUB_CLIENT_SECRET');
    const oldId = this.env('NAVER_SEARCH_CLIENT_ID');
    const oldKey = this.env('NAVER_SEARCH_CLIENT_SECRET');
    if (!(hubId && hubKey) && !(oldId && oldKey)) {
      return {
        ok: false,
        reason: '네이버 검색 키가 없어요 (NAVER_HUB_CLIENT_ID · SECRET)',
        items: [],
      };
    }
    try {
      const now = Date.now();
      const lists = await Promise.all(
        NEWS_TOPICS.map(async (t) => {
          const pages = await Promise.all(
            Array.from({ length: NEWS_PAGES }, async (_, p) => {
              const qs = `query=${encodeURIComponent(t.query)}&display=${NEWS_DISPLAY}&start=${p * NEWS_DISPLAY + 1}`;
              const [url, headers]: [string, Record<string, string>] =
                hubId && hubKey
                  ? [
                      `https://naverapihub.apigw.ntruss.com/search/v1/news?${qs}`,
                      {
                        'X-NCP-APIGW-API-KEY-ID': hubId,
                        'X-NCP-APIGW-API-KEY': hubKey,
                      },
                    ]
                  : [
                      `https://openapi.naver.com/v1/search/news.json?${qs}`,
                      {
                        'X-Naver-Client-Id': oldId!,
                        'X-Naver-Client-Secret': oldKey!,
                      },
                    ];
              const r = await fetch(url, {
                headers,
                signal: AbortSignal.timeout(8000),
              });
              if (!r.ok) {
                const body = (await r.text().catch(() => '')).slice(0, 200);
                throw new Error(`네이버 뉴스 ${r.status} ${body}`.trim());
              }
              const j = (await r.json()) as { items?: NaverNewsItem[] };
              return j.items ?? [];
            }),
          );
          return pickNews(t.label, pages.flat(), now);
        }),
      );
      const v = { ok: true, items: lists.flat() };
      this.newsCache = { at: now, v };
      return v;
    } catch (e) {
      const msg = (e as Error).message;
      this.logger.warn(`뉴스를 못 가져왔어요: ${msg}`);
      const code = /네이버 뉴스 (\d{3})/.exec(msg)?.[1];
      const why =
        code === '401' || code === '403'
          ? ' (키 권한: NAVER API HUB 앱에 검색 API가 켜져 있는지 확인)'
          : code === '429'
            ? ' (하루 호출 한도 초과)'
            : code
              ? ` (네이버 ${code})`
              : (e as Error).name === 'TimeoutError'
                ? ' (응답 시간 초과)'
                : '';
      return { ok: false, reason: `뉴스를 가져오지 못했어요${why}`, items: [] };
    }
  }

  async festivals(): Promise<Part<FestivalItem>> {
    const today = kstDate();
    if (
      this.festCache &&
      this.festCache.day === today &&
      Date.now() - this.festCache.at < FEST_TTL
    )
      return this.festCache.v;
    const key = this.env('TOUR_API_KEY');
    if (!key) {
      return {
        ok: false,
        reason: '관광공사 축제 정보 키가 없어요 (TOUR_API_KEY)',
        items: [],
      };
    }
    try {
      const stores = (
        await this.prisma.store.findMany({
          where: { status: 'OPEN', type: { not: 'PARTNER' } },
          select: { name: true, lat: true, lng: true },
        })
      ).flatMap((s) =>
        s.lat != null && s.lng != null
          ? [{ name: s.name, lat: s.lat, lng: s.lng }]
          : [],
      );
      // 이미 시작해 진행 중인 행사도 잡도록 60일 전부터 시작한 것을 받아 거른다
      const from = new Date(Date.now() + 9 * 3600_000 - 60 * 86400_000)
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, '');
      const all: TourFestival[] = [];
      for (let page = 1; page <= 5; page++) {
        const url =
          'https://apis.data.go.kr/B551011/KorService2/searchFestival2' +
          `?serviceKey=${serviceKeyParam(key)}&MobileOS=ETC&MobileApp=thebesir&_type=json` +
          `&arrange=A&numOfRows=500&pageNo=${page}&eventStartDate=${from}`;
        const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
        const text = await r.text();
        if (!r.ok || !text.startsWith('{')) {
          throw new Error(`TourAPI ${r.status}: ${text.slice(0, 120)}`);
        }
        const j = JSON.parse(text) as {
          response?: {
            body?: {
              totalCount?: number;
              items?: { item?: TourFestival[] | TourFestival } | '';
            };
          };
        };
        const body = j.response?.body;
        const it =
          body?.items && typeof body.items === 'object' ? body.items.item : [];
        const list = Array.isArray(it) ? it : it ? [it] : [];
        all.push(...list);
        if (!list.length || all.length >= (body?.totalCount ?? 0)) break;
      }
      const v = { ok: true, items: pickFestivals(all, stores, today) };
      this.festCache = { at: Date.now(), day: today, v };
      return v;
    } catch (e) {
      this.logger.warn(`축제 정보를 못 가져왔어요: ${(e as Error).message}`);
      return { ok: false, reason: '축제 정보를 가져오지 못했어요', items: [] };
    }
  }
}
