/**
 * 브리핑 뉴스 · 축제 (순수 함수, news-rules.spec.ts).
 * - 뉴스: 네이버 뉴스 검색 (NAVER API HUB 먼저, 없으면 예전 개발자센터 키)
 * - 축제: 한국관광공사 TourAPI(공공데이터포털) 행사 정보, 운영 매장 근처(15km)만
 */

/** 뉴스 주제: 기존 브리핑의 '쭈꾸미 소식' · '외식 트렌드' */
export const NEWS_TOPICS = [
  { key: 'jjukkumi', label: '쭈꾸미 소식', query: '쭈꾸미' },
  { key: 'trend', label: '외식 트렌드', query: '외식 프랜차이즈' },
] as const;

export interface NaverNewsItem {
  title: string;
  originallink?: string;
  link: string;
  description?: string;
  pubDate: string; // RFC 822
}

export interface NewsItem {
  topic: string;
  title: string;
  link: string;
  summary: string;
  date: string; // YYYY-MM-DD (KST)
}

export interface TourFestival {
  title: string;
  addr1?: string;
  eventstartdate: string; // YYYYMMDD
  eventenddate: string;
  mapx?: string; // 경도
  mapy?: string; // 위도
  contentid?: string;
}

export interface FestivalItem {
  title: string;
  address: string;
  start: string; // YYYY-MM-DD
  end: string;
  store: string; // 가장 가까운 매장
  km: number;
  link: string;
}

export function stripTags(s: string) {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .trim();
}

const kstYmd = (t: number) =>
  new Date(t + 9 * 3600_000).toISOString().slice(0, 10);

/**
 * 네이버 뉴스 결과 → 최근 days 일, 같은 제목 빼고 max 개.
 * 네이버가 2027-01-25 부터 sort=date(최신순)를 막아 정확도순으로 받으므로 여기서 날짜 최신순으로 다시 늘어놓는다
 */
export function pickNews(
  topic: string,
  items: NaverNewsItem[],
  now: number,
  days = 7,
  max = 4,
): NewsItem[] {
  const seen = new Set<string>();
  const out: NewsItem[] = [];
  const byDate = items
    .map((i) => ({ i, t: Date.parse(i.pubDate) }))
    .sort((a, b) => (b.t || 0) - (a.t || 0));
  for (const { i, t } of byDate) {
    if (!Number.isFinite(t) || now - t > days * 86400_000) continue;
    const title = stripTags(i.title);
    const key = title.replace(/\s+/g, '').slice(0, 30);
    if (!title || seen.has(key)) continue;
    seen.add(key);
    out.push({
      topic,
      title,
      link: i.originallink || i.link,
      summary: stripTags(i.description ?? '').slice(0, 140),
      date: kstYmd(t),
    });
    if (out.length >= max) break;
  }
  return out;
}

/** 두 좌표 사이 거리(km) */
export function km(lat1: number, lng1: number, lat2: number, lng2: number) {
  const r = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * r) / 2) ** 2 +
    Math.cos(lat1 * r) *
      Math.cos(lat2 * r) *
      Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

const ymd = (s: string) =>
  /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : '';

/**
 * 행사 목록 → 오늘 열려 있거나 within 일 안에 시작하는 것 중, 운영 매장에서 radius km 안인 것.
 * 시작일 순, 같은 행사는 하나로.
 */
export function pickFestivals(
  items: TourFestival[],
  stores: { name: string; lat: number; lng: number }[],
  today: string,
  within = 30,
  radius = 15,
  max = 8,
): FestivalItem[] {
  const until = kstYmd(
    Date.parse(`${today}T00:00:00+09:00`) + within * 86400_000,
  );
  const seen = new Set<string>();
  const out: FestivalItem[] = [];
  for (const f of items) {
    const start = ymd(f.eventstartdate);
    const end = ymd(f.eventenddate) || start;
    if (!start || end < today || start > until) continue;
    const lng = Number(f.mapx);
    const lat = Number(f.mapy);
    if (!lat || !lng) continue;
    let best: { store: string; km: number } | null = null;
    for (const s of stores) {
      const d = km(s.lat, s.lng, lat, lng);
      if (d <= radius && (!best || d < best.km))
        best = { store: s.name, km: d };
    }
    if (!best) continue;
    const title = stripTags(f.title);
    if (seen.has(title)) continue;
    seen.add(title);
    out.push({
      title,
      address: f.addr1 ?? '',
      start,
      end,
      store: best.store,
      km: Math.round(best.km * 10) / 10,
      link: `https://search.naver.com/search.naver?query=${encodeURIComponent(title)}`,
    });
  }
  return out
    .sort((a, b) =>
      a.start < b.start ? -1 : a.start > b.start ? 1 : a.km - b.km,
    )
    .slice(0, max);
}

/** 공공데이터포털 키: 인코딩된 키(% 포함)를 붙여 넣어도, 디코딩 키를 넣어도 되게 */
export function serviceKeyParam(key: string) {
  return key.includes('%') ? key : encodeURIComponent(key);
}
