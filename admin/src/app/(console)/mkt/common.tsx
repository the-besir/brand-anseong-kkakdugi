'use client';

import { placeIdOf as sharedPlaceIdOf } from '@the-besir/shared';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Sk,
  SkChart,
  SkChips,
  SkKpis,
  SkTable,
  SkWrap,
  toast,
  ChipBar,
} from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/* 마케팅 화면 공용: 기존 본사앱(viewMkt)의 마크업을 같은 클래스로 옮긴 것. 마케팅 API 가 아직 없어 숫자는 비어 있다. */

export interface Store {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  address: string | null;
  hours: string | null;
  /** 매장 관리 › 지역 (게시물 {지역}) */
  region?: string | null;
  /** 예전 매장 관리 › 동네 (2027-01-01 부터 안 씀, 게시물 {동네} 도 지역으로 바뀐다) */
  hoods?: string | null;
  links: {
    place?: string;
    insta?: string;
    blog?: string;
    kakao?: string;
    threads?: string;
  } | null;
}

/** 기존 앱의 openSt(): 폐업 아닌 매장 (거래처 제외) */
export const openStores = (rows: Store[] | null) =>
  (rows ?? []).filter((s) => s.type !== 'PARTNER' && s.status !== 'CLOSED');

export const IG_HQ = 'https://www.instagram.com/ggagdugi.official';
export const nUrl = (u?: string | null) =>
  String(u || '')
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\/+$/, '');
export const igHandle = (u?: string | null) =>
  (
    (String(u || '').match(/instagram\.com\/([A-Za-z0-9._]+)/) || [])[1] || ''
  ).toLowerCase();

/** 매장 → 네이버 플레이스 id (shared/places.ts, 서버 수집과 같은 규칙) */
export const placeIdOf = (s: Store) => sharedPlaceIdOf(s);
export const placeUrl = (s: Store) =>
  s.links?.place ||
  (placeIdOf(s) ? `https://m.place.naver.com/restaurant/${placeIdOf(s)}` : '');

/* ---- 날짜 (한국 시간) ---- */
export const today = () =>
  new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
/** 기존 snsDates: 일간 14일 · 주간 12주 · 년간 12개월 */
export function snsDates(mode: string) {
  const td = today();
  if (mode === 'week')
    return Array.from({ length: 12 }, (_, i) => addDays(td, -7 * (11 - i)));
  if (mode === 'year')
    return Array.from({ length: 12 }, (_, i) => {
      const ym = addYm(td.slice(0, 7), i - 11);
      if (i === 11) return td;
      const [y, m] = ym.split('-').map(Number);
      return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    });
  return Array.from({ length: 14 }, (_, i) => addDays(td, i - 13));
}
export const dLab = (d: string, mode: string) =>
  mode === 'year' ? `${Number(d.slice(5, 7))}월` : d.slice(5).replace('-', '/');
export const fmt = (v: number | null | undefined) =>
  v == null ? '' : v.toLocaleString('ko-KR');

/** 기존 kpi(): `card kpi` */
export function KpiBox({
  l,
  v,
  s,
  cls,
}: {
  l: ReactNode;
  v: ReactNode;
  s?: ReactNode;
  cls?: string;
}) {
  return (
    <div className="card kpi">
      <div className="l">{l}</div>
      <div className={`v ${cls || ''}`}>{v}</div>
      {s ? <div className="s">{s}</div> : null}
    </div>
  );
}

/** 기존 delta(): 값이 없으면 — */
export function Delta({ v, unit = '' }: { v: number | null; unit?: string }) {
  if (v == null) return <span className="mut">—</span>;
  if (v > 0)
    return (
      <span className="grn">
        +{fmt(v)}
        {unit}
      </span>
    );
  if (v < 0)
    return (
      <span className="red">
        {fmt(v)}
        {unit}
      </span>
    );
  return <span className="mut">0{unit}</span>;
}
/** 아직 쌓인 기록이 없을 때 */
export const Stacking = () => <span className="mut">쌓이는 중</span>;

/* ---- 서버 (mkt API) ---- */
export interface MktStoreRow {
  storeId: string;
  name: string;
  visitorReviews: number | null;
  blogReviews: number | null;
  rating: number | null;
  today: number | null;
  d7: number | null;
  new7: number;
  new30: number;
  pos: number;
  neg: number;
  todo: number;
  drafts: number;
  approved: number;
  posted: number;
  replyRate: number | null;
  latest: string | null;
  total: number;
  igUnanswered: number;
  series: {
    date: string;
    visitorReviews: number | null;
    blogReviews: number | null;
  }[];
}
export interface MktSummary {
  /** nvAuto: 네이버 리뷰 자동 답글을 켠 매장 (매장 id → 켠 시각) */
  settings: {
    tone: string;
    autoPost: boolean;
    autoReply?: boolean;
    /** 인스타 · 스레드 댓글 자동 답글을 켠 채널 (채널 → 켠 시각) */
    snsAuto?: Partial<Record<'ig' | 'th', string>>;
    nvAuto?: Record<string, string>;
    /** 리뷰 대상: 5(5점만) · 4(4점 이상) · 1(별점 상관없이 좋은 리뷰) */
    reviewTarget?: 5 | 4 | 1;
    /** 댓글 대상: all(질문 뺀 모든 댓글) · pos(좋은 댓글만) */
    commentTarget?: 'all' | 'pos';
  };
  lastSync: { at: string | null; status: string; error: string | null } | null;
  kpi: {
    new7: { nv: number; ig: number; th: number };
    todo: number;
    noDraft: number;
    drafts: number;
    waiting: number;
    queued: number;
    posted30: number;
    total30: number;
    pos30: number;
    neg30: number;
    hqUnanswered: number;
  };
  stores: MktStoreRow[];
}
export interface InboxItem {
  id: string;
  ch: 'nv' | 'ig' | 'th';
  storeId: string | null;
  author: string | null;
  rating: number | null;
  body: string;
  at: string | null;
  url: string | null;
  replyBody: string | null;
  replyStatus: string;
  repliedAt: string | null;
  sent: 'pos' | 'neg' | 'neu';
  pos: string[];
  neg: string[];
  needsHq: boolean;
  note: string | null;
  /** AI 분류: pos · neg · mix(만족 속 아쉬움) · neu. 아직 없으면 null */
  ai?: string | null;
  /** AI 가 뽑은 불만 요지 */
  aiNote?: string | null;
  /** 자동 답글 예정 시각 (가져오고 10분 뒤 첫 10분 칸, 리뷰 · 댓글이 쓰이고 대략 1시간 ~ 1시간 20분 뒤) */
  autoAt?: string | null;
  /** 사람이 '직접 등록함'으로 게시됨을 만든 것 (되돌릴 수 있다) */
  manual?: boolean;
  /** 네이버 리뷰: 플레이스 연동 여부 (false 면 답글을 올릴 수 없다, 확인 전이면 null) */
  nvLinked?: boolean | null;
}

/** 마케팅 첫 화면 숫자 (탭끼리 같이 쓴다) */
export function useMktSummary() {
  const [d, setD] = useState<MktSummary | null>(null);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패해도 끝)
  const reload = useCallback(() => {
    api<MktSummary>('mkt/summary')
      .then(setD)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);
  useEffect(reload, [reload]);
  return { d, ready, reload };
}

/** 마케팅 탭 첫 불러오기 뼈대: 수집 줄 · 매장 칩 → 숫자 칸 → 그래프 → 표 */
export function MktSkel({
  kpis = 4,
  table = true,
}: {
  kpis?: number;
  table?: boolean;
}) {
  return (
    <SkWrap className="sk-page">
      <Sk w={260} h={12} />
      <SkChips n={5} />
      <SkKpis n={kpis} />
      <SkChart h={190} />
      {table && <SkTable rows={6} cols={5} />}
    </SkWrap>
  );
}

const dtShort = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

type CollectorStatus = {
  configured: boolean;
  workers: { name: string; minutesAgo: number | null }[];
  queued: number;
  failed24h: number;
};
let COL: Promise<CollectorStatus | null> | null = null;
/** 맥미니 수집기 상태 (화면마다 한 번) */
function useCollector() {
  const [s, setS] = useState<CollectorStatus | null>(null);
  useEffect(() => {
    COL ??= api<CollectorStatus>('collector/status').catch(() => null);
    void COL.then(setS);
  }, []);
  return s;
}
/** 수집기 상태 한 줄: 네이버 리뷰 · 지표는 맥미니 수집기(브라우저)가 가져온다 */
function collectorNote(c: CollectorStatus | null) {
  if (!c)
    return '네이버 리뷰는 하루 세 번(8 · 13 · 20시), 리뷰 수 · 별점은 30분마다 맥미니 수집기가 가져와요.';
  if (!c.configured)
    return '맥미니 수집기가 설정되지 않았어요 (서버 COLLECTOR_TOKEN). 그 전에는 리뷰 붙여넣기로 넣을 수 있어요.';
  const w = c.workers
    .filter((x) => !/-ai$/.test(x.name))
    .sort((a, b) => (a.minutesAgo ?? 1e9) - (b.minutesAgo ?? 1e9))[0];
  const m = w?.minutesAgo;
  if (m == null || m > 60)
    return `맥미니 수집기 연락 없음${m != null ? ` (${m >= 120 ? Math.round(m / 60) + '시간' : m + '분'} 전)` : ''}. 맥미니가 켜져 있는지 확인해 주세요.`;
  return `맥미니 수집기 연결됨 (${m < 1 ? '방금' : m + '분 전'} 연락) · 리뷰 하루 세 번(8 · 13 · 20시) · 리뷰 수 · 별점 30분마다${c.failed24h ? ` · 24시간 실패 ${c.failed24h}건` : ''}`;
}

/** 기존 mktSyncBar(): 수집 상태 줄. 네이버 리뷰 수집은 맥미니 수집기(브라우저)가 한다 */
export function SyncBar({
  sync,
  onReload,
  note,
  busy,
}: {
  sync?: MktSummary['lastSync'];
  onReload?: () => void;
  note?: string;
  /** 새로고침이 서버 수집을 기다리는 중 */
  busy?: boolean;
}) {
  const col = useCollector();
  return (
    <div className="card" style={{ marginBottom: 14, padding: '12px 16px' }}>
      <div className="row wrap" style={{ gap: 10 }}>
        {sync ? (
          <span className={`tag ${sync.status === 'FAILED' ? 'red' : 'grn'}`}>
            {sync.status === 'FAILED' ? '수집 실패' : '수집됨'}
          </span>
        ) : (
          <span className="tag">수집 전</span>
        )}
        <span className="sm">
          마지막 수집 <b>{dtShort(sync?.at)}</b>
        </span>
        <span className="xs mut">
          {sync?.error ? sync.error : (note ?? collectorNote(col))}
        </span>
        <span className="grow" />
        {onReload && (
          <button className="btn sm ghost" onClick={onReload} disabled={busy}>
            {busy ? '가져오는 중…' : '새로고침'}
          </button>
        )}
      </div>
    </div>
  );
}

/** 기존 mktStoreSeg(): 전체 + 매장 버튼 */
export function StoreSeg({
  list,
  cur,
  onPick,
}: {
  list: [string, string][];
  cur: string;
  onPick: (id: string) => void;
}) {
  return (
    <ChipBar
      label="매장"
      items={([['', '전체']] as [string, string][]).concat(list)}
      value={cur}
      onChange={onPick}
    />
  );
}

/** 기간 토글 (일간 · 주간 · 년간 등) */
export function Seg<K extends string>({
  items,
  cur,
  onPick,
}: {
  items: [K, string][];
  cur: K;
  onPick: (k: K) => void;
}) {
  return <ChipBar items={items} value={cur} onChange={onPick} />;
}

export interface Series {
  name: string;
  color: string;
  data: (number | null)[];
}
/** 기존 countChart(): 선 그래프. 숫자가 없으면 빈 상태 */
export function CountChart({
  labels,
  series,
  hgt = 180,
  unit = '',
}: {
  labels: string[];
  series: Series[];
  hgt?: number;
  unit?: string;
}) {
  const all = series
    .flatMap((s) => s.data)
    .filter((v): v is number => v != null);
  if (!all.length) return <div className="empty">아직 쌓인 숫자가 없어요</div>;
  const W = 640,
    H = hgt,
    P = 34;
  let mx = Math.max(...all),
    mn = Math.min(...all);
  if (mx === mn) {
    mx += 1;
    mn = Math.max(0, mn - 1);
  }
  const pad = (mx - mn) * 0.12;
  mx += pad;
  mn = Math.max(0, mn - pad);
  const x = (i: number) => P + (i * (W - P * 2)) / (labels.length - 1 || 1);
  const y = (v: number) => H - 22 - ((v - mn) / (mx - mn)) * (H - 40);
  const step = Math.ceil(labels.length / 12);
  return (
    <>
      <div className="legend">
        {series.map((s) => (
          <span key={s.name}>
            <i style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block' }}>
        {[0, 0.5, 1].map((f) => {
          const v = mn + (mx - mn) * f;
          return (
            <g key={f}>
              <line x1={P} x2={W - P} y1={y(v)} y2={y(v)} stroke="#222226" />
              <text
                x={P - 4}
                y={y(v) + 3}
                fill="#5f5f66"
                fontSize="9"
                textAnchor="end"
              >
                {fmt(Math.round(v))}
              </text>
            </g>
          );
        })}
        {series.map((s) => {
          const pts = s.data.map((v, i) =>
            v == null ? null : ([x(i), y(v)] as const),
          );
          let d = '';
          pts.forEach((p, i) => {
            if (!p) return;
            d +=
              (d && pts[i - 1] ? 'L' : 'M') +
              p[0].toFixed(1) +
              ' ' +
              p[1].toFixed(1);
          });
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={s.color} strokeWidth="2" />
              {pts.map((p, i) =>
                p ? (
                  <circle key={i} cx={p[0]} cy={p[1]} r="2.6" fill={s.color}>
                    <title>{`${labels[i]} ${s.name}: ${fmt(s.data[i])}${unit}`}</title>
                  </circle>
                ) : null,
              )}
            </g>
          );
        })}
        {labels.map((l, i) =>
          i % step ? null : (
            <text
              key={i}
              x={x(i)}
              y={H - 6}
              fill="#7a7a80"
              fontSize="10"
              textAnchor="middle"
            >
              {l}
            </text>
          ),
        )}
      </svg>
    </>
  );
}

/** 카드 제목 오른쪽 기간 토글이 붙은 추이 카드 */
export function TrendCard<K extends string>({
  title,
  mode,
  modes,
  onMode,
  series,
  unit,
}: {
  title: ReactNode;
  mode: K;
  modes: [K, string][];
  onMode: (k: K) => void;
  /** at: 그 날짜의 값 (없으면 빈 그래프) */
  series: {
    name: string;
    color: string;
    at?: (date: string) => number | null;
  }[];
  unit?: string;
}) {
  const dates = snsDates(mode);
  const S: Series[] = series.map((s) => ({
    name: s.name,
    color: s.color,
    data: dates.map((d) => (s.at ? s.at(d) : null)),
  }));
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>
        {title}{' '}
        <span className="r">
          <Seg items={modes} cur={mode} onPick={onMode} />
        </span>
      </h3>
      <CountChart
        labels={dates.map((d) => dLab(d, mode))}
        series={S}
        hgt={190}
        unit={unit}
      />
    </div>
  );
}

export const SNS_MODES: ['day' | 'week' | 'year', string][] = [
  ['day', '일간'],
  ['week', '주간'],
  ['year', '년간'],
];

/** 기존 stPill(): 계정 상태 (아직 확인 전) */
export function StPill({ big }: { big?: boolean }) {
  return (
    <span
      className="tag"
      style={big ? { fontSize: 12.5, padding: '4px 12px' } : undefined}
    >
      확인 전
    </span>
  );
}

/** 마케팅 하위 메뉴로 나간 화면. 탭 안 링크(onTab('reply') 등)는 이 주소로 옮긴다 */
export const MKT_PAGES: Record<string, string> = {
  acct: '/mkt/set?tab=acct',
  post: '/mkt/post',
  reply: '/mkt/reply',
  links: '/mkt/set?tab=links',
};

/** 인스타 · 스레드 로그인(OAuth)에서 돌아옴: 결과를 알리고 주소에서 지운다 */
export function metaReturn() {
  const u = new URL(window.location.href);
  const q = u.searchParams;
  const ok = q.get('meta_ok');
  const err = q.get('meta_error');
  if (!ok && !err) return;
  const name = (ok ?? q.get('ch')) === 'th' ? '스레드' : '인스타';
  toast(
    ok
      ? (q.get('msg') ?? `${name}를 연결했어요`)
      : err === 'access_denied' || err === 'denied'
        ? `${name} 연결을 취소했어요`
        : `${name} 연결 실패: ${err}`,
    5000,
  );
  ['meta_ok', 'meta_error', 'ch', 'msg'].forEach((k) => q.delete(k));
  window.history.replaceState(null, '', u);
}

/** 하위 메뉴 화면 공용: 매장 목록 */
export function useMktStores() {
  const [rows, setRows] = useState<Store[] | null>(null);
  useEffect(() => {
    api<Store[]>('stores')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setRows([]); // 탭들은 null 을 빈 목록으로 다뤄서 같은 화면, 뼈대만 걷힌다
      });
  }, []);
  return rows;
}
