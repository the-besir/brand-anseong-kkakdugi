'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, Sk, SkWrap, TbTrendChart } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dLab, snsDates } from '../common';
import './mkt-n.css';

/**
 * 마케팅 2차 공용 부품. 분석(/mkt)이 먼저 만들고, 댓글 관리 · 게시물 · 매장 링크 · 계정 화면이 같이 쓴다.
 *  - 모양은 mkt-n.css (이름은 .tb-mkt-)
 *  - 화면 뼈대: <div className="tb-stack"> → 조절 줄(.tb-ctl, 오른쪽에 MktSync) → 알림 줄(MktAlert, 손볼 일이 있을 때만)
 *    → 대표 숫자(TbPanel .tb-hero) → 패널(TbPanel) → 설명 줄(.tb-foot)
 *  - 창은 MktDialog (공용 Modal 은 .tb 밖에 그려져서 2차 모양이 안 먹는다)
 */

export type Mode = 'day' | 'week' | 'year';
export const MODES: readonly (readonly [Mode, string])[] = [
  ['day', '일간'],
  ['week', '주간'],
  ['year', '년간'],
];

/* ---------- 숫자 · 날짜 ---------- */
export const n0 = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('ko-KR'));
/** 2026-12-19 → 12/19 */
export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
export const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export function sumOrNull(v: (number | null | undefined)[]) {
  const n = v.filter((x): x is number => x != null);
  return n.length ? n.reduce((a, b) => a + b, 0) : null;
}
export const diffOf = (a: number | null | undefined, b: number | null | undefined) => (a == null || b == null ? null : a - b);
/** 방금 · 14분 전 · 3시간 전 · 12/18 21:40 */
export function agoText(iso: string | null | undefined) {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (!isFinite(t)) return '—';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  if (m < 24 * 60) return `${Math.floor(m / 60)}시간 전`;
  return new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
/** 세로축 짧은 표기 */
export const axisShort = (v: number) => (Math.abs(v) >= 100000 ? `${Number((v / 10000).toFixed(1))}만` : v.toLocaleString('ko-KR'));

/* ---------- 늘고 준 수: 세모 + 절댓값 + 색. chip 은 옅은 바탕 이름표 ---------- */
export function Gain({ v, unit = '', chip }: { v: number | null | undefined; unit?: string; chip?: boolean }) {
  if (v == null || !isFinite(v)) return <span className="tb-delta tb-flat">—</span>;
  const cls = v > 0 ? 'tb-up' : v < 0 ? 'tb-down' : 'tb-flat';
  return (
    <span className={`tb-delta ${cls} ${chip ? 'tb-delta-chip' : ''}`}>
      {v ? (
        <svg className="tb-delta-i" viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
          <path d={v > 0 ? 'M4 1l3.5 6h-7z' : 'M4 7L.5 1h7z'} />
        </svg>
      ) : null}
      <span className="tb-sr">{v > 0 ? '늘어남' : v < 0 ? '줄어듦' : '변화 없음'}</span>
      {Math.abs(v).toLocaleString('ko-KR')}
      {unit}
    </span>
  );
}

/* ---------- 두세 칸 전환 · 칩 (공용 .tb-seg 모양) ---------- */
export function MktSeg<K extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: readonly (readonly [K, ReactNode])[];
  value: K;
  onChange: (k: K) => void;
  label: string;
}) {
  return (
    <div className="tb-seg" role="group" aria-label={label}>
      {items.map(([k, l]) => (
        <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>
          {l}
        </button>
      ))}
    </div>
  );
}

/* ---------- 수집 상태 한 줄 (조절 줄 오른쪽) ---------- */
export type Tone = 'ok' | 'warn' | 'risk' | 'off';
export function MktSync({ tone, label, sub, title }: { tone: Tone; label: string; sub?: ReactNode; title?: string }) {
  return (
    <span className="tb-mkt-sync" title={title}>
      <i className={`tb-mkt-dot is-${tone}`} aria-hidden="true" />
      <b>{label}</b>
      {sub ? <span>{sub}</span> : null}
    </span>
  );
}

/* ---------- 알림 줄: 토큰 만료 · 연결 전처럼 손볼 일이 있을 때만 ---------- */
export function MktAlert({ tone = 'warn', head, children, action }: { tone?: 'warn' | 'risk' | 'info'; head: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className={`tb-mkt-alert is-${tone}`} role={tone === 'info' ? 'note' : 'alert'}>
      <b>{head}</b>
      <span>{children}</span>
      {action}
    </div>
  );
}

/* ---------- 바깥 주소로 가는 작은 아이콘 링크 ---------- */
export function ExtIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" />
    </svg>
  );
}
export function ExtLink({ href, label }: { href: string; label: string }) {
  if (!href) return <span />;
  return (
    <a className="tb-mkt-go" href={href} target="_blank" rel="noreferrer" aria-label={label} title={label}>
      <ExtIcon />
    </a>
  );
}

/* ---------- 패널 맨 아래 펼침 줄 ---------- */
export function MktMore({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={onToggle}>
      {children}
      <Icon name="chevD" size={16} />
    </button>
  );
}

/* ---------- 빈 상태: 무엇이 비었는지 + 다음에 할 일 ---------- */
export function MktEmpty({ head, children, action }: { head: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="tb-mkt-empty">
      <p>
        <b>{head}</b>
        {children}
      </p>
      {action}
    </div>
  );
}

/* ---------- 이름 · 막대 · 숫자 한 줄씩 ---------- */
export interface BarRow {
  k: string;
  name: ReactNode;
  v: number;
  /** 막대 길이에 쓸 값 (없으면 v) */
  w?: number;
  sub?: ReactNode;
  tone?: 'up' | 'down';
  /** 막대 끝에 빨간 조각으로 보일 몫 (예: 그 주제의 불만 수) */
  neg?: number;
  title?: string;
}
export function MktBars({
  rows,
  unit = '',
  label,
  wide,
  tight,
}: {
  rows: BarRow[];
  unit?: string;
  label: string;
  /** 이름이 긴 줄 (매장 · 채널 이름) */
  wide?: boolean;
  /** 이름이 아주 짧은 줄 (5점 ~ 1점) */
  tight?: boolean;
}) {
  const mx = Math.max(1, ...rows.map((r) => r.w ?? r.v));
  const hasSub = rows.some((r) => r.sub !== undefined);
  const pc = (v: number) => `${Math.max(0, (v / mx) * 100).toFixed(1)}%`;
  return (
    <ul className={`tb-mkt-bl ${hasSub ? 'has-s' : ''} ${wide ? 'is-wide' : ''} ${tight ? 'is-tight' : ''}`} aria-label={label}>
      {rows.map((r) => (
        <li key={r.k} title={r.title}>
          <span className="n">{r.name}</span>
          <span className="b">
            {r.neg != null ? (
              <>
                <i style={{ width: pc((r.w ?? r.v) - r.neg) }} />
                {r.neg > 0 ? <i className="is-down" style={{ width: pc(r.neg) }} /> : null}
              </>
            ) : (
              <i className={r.tone ? `is-${r.tone}` : undefined} style={{ width: `${Math.max(2, ((r.w ?? r.v) / mx) * 100).toFixed(1)}%` }} />
            )}
          </span>
          <span className="v">
            {n0(r.v)}
            {unit}
          </span>
          {hasSub ? <span className="s">{r.sub}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/* ---------- 선 하나 흐름 차트 (공용 TbTrendChart, 견줄 선 없이) ---------- */
export interface LinePt {
  label: string;
  v: number | null;
}
export function MktLine({
  points,
  name,
  unit,
  sel,
  onSel,
  height = 240,
  format,
  formatAxis,
  smooth = true,
}: {
  points: LinePt[];
  name: string;
  unit: string;
  sel: number;
  onSel: (i: number) => void;
  height?: number;
  /** 말풍선 값 (기본: 천 단위 쉼표 + 단위) */
  format?: (v: number) => string;
  formatAxis?: (v: number) => string;
  /** 점 사이를 부드럽게 (별점처럼 오르내림이 큰 값은 꺾은선이 정직하다) */
  smooth?: boolean;
}) {
  return (
    <div className="tb-mkt-one">
      <TbTrendChart
        points={points.map((p) => ({ label: p.label, cur: p.v, prev: null }))}
        curName={name}
        prevName=""
        selected={sel}
        onSelect={onSel}
        format={format ?? ((v) => `${n0(Math.round(v))}${unit}`)}
        formatAxis={formatAxis ?? axisShort}
        height={height}
        smooth={smooth}
      />
    </div>
  );
}

/* ---------- 기간 막대: 쌓은 막대 + 진행 중인 기간은 기간 끝 예상까지 점선 상자 ---------- */
export interface PBar {
  key: string;
  label: string;
  /** 위에서부터 쌓을 조각. t 진한 주홍 · s 옅은 주홍 · n 부정(빨강) · o 나머지(회색) */
  parts: { cls: 't' | 's' | 'n' | 'o'; v: number }[];
  total: number;
  /** 진행 중인 기간의 끝 예상 (점선 상자) */
  proj?: number;
  now?: boolean;
  /** 막대 아래 작은 글자 (바로 앞 기간 대비 · 예상) */
  d?: ReactNode;
  dCls?: string;
  title?: string;
}
export function PeriodBars({ bars, label, small, dense }: { bars: PBar[]; label: string; small?: boolean; /** 칸이 많을 때: 값 · 아래 글자를 숨기고 이름은 몇 칸마다 */ dense?: boolean }) {
  const H = small ? 136 : 168;
  const mx = Math.max(1, ...bars.map((b) => Math.max(b.total, b.proj ?? 0)));
  const h = (v: number) => `${((v / mx) * H).toFixed(1)}px`;
  const step = dense ? Math.max(1, Math.ceil(bars.length / 8)) : 1;
  return (
    <div className={`tb-mkt-gb ${small ? 'is-s' : ''}`} role="group" aria-label={label}>
      {bars.map((b, i) => (
        <div key={b.key} className={`tb-mkt-gb-c ${b.now ? 'is-now' : ''}`} title={b.title}>
          {dense ? null : <span className="v">{n0(b.total)}</span>}
          <span className="b">
            <span className={`st ${b.proj != null ? 'is-p' : ''}`} style={b.proj != null ? { height: h(Math.max(b.proj, b.total)) } : undefined}>
              {b.parts
                .filter((p) => p.v > 0)
                .map((p) => (
                  <i key={p.cls} className={p.cls} style={{ height: h(p.v) }} />
                ))}
            </span>
          </span>
          <span className="x">{dense && (bars.length - 1 - i) % step ? ' ' : b.label}</span>
          {dense ? null : <span className={`d ${b.dCls ?? ''}`}>{b.d ?? ' '}</span>}
        </div>
      ))}
    </div>
  );
}

/** 마지막으로 값이 있는 칸 */
export const lastAt = (pts: LinePt[]) => {
  for (let i = pts.length - 1; i >= 0; i--) if (pts[i].v != null) return i;
  return Math.max(0, pts.length - 1);
};

/**
 * 흐름 한 덩어리: 제목 줄(지표 칩 · 기간) + 고른 날 읽기 줄 + 선 차트.
 * 크기가 다른 지표(팔로워 5만 · 댓글 400)를 한 차트에 같이 그리면 둘 다 평평해져서, 하나씩 골라 그린다.
 */
export function MktFlow<K extends string>({
  title,
  note,
  metrics,
  metric,
  onMetric,
  mode,
  onMode,
  at,
  unit,
  height = 232,
}: {
  title: string;
  note?: ReactNode;
  metrics?: readonly (readonly [K, string])[];
  metric?: K;
  onMetric?: (k: K) => void;
  mode: Mode;
  onMode: (m: Mode) => void;
  /** 그 날짜의 값 (없으면 null) */
  at: (date: string) => number | null;
  unit: string;
  height?: number;
}) {
  const dates = snsDates(mode);
  const pts: LinePt[] = dates.map((d) => ({ label: dLab(d, mode), v: at(d) }));
  const [sel, setSel] = useState<number | null>(null);
  useEffect(() => setSel(null), [mode, metric]);
  const i = sel ?? lastAt(pts);
  const v = pts[i]?.v ?? null;
  const pv = i > 0 ? (pts[i - 1]?.v ?? null) : null;
  const name = metrics?.find(([k]) => k === metric)?.[1] ?? title;
  const per = mode === 'day' ? '전날' : mode === 'week' ? '한 주 전' : '한 달 전';
  const dl = mode === 'year' ? `${dates[i]?.slice(0, 4)}년 ${pts[i]?.label}` : pts[i]?.label;
  const empty = pts.every((p) => p.v == null);
  return (
    <>
      <header className="tb-sec-h">
        <h2>{title}</h2>
        {note ? <p>{note}</p> : null}
        <div className="tb-sec-a">
          {metrics && metric && onMetric ? <MktSeg label="그릴 지표" items={metrics} value={metric} onChange={onMetric} /> : null}
          <MktSeg label="기간" items={MODES} value={mode} onChange={onMode} />
        </div>
      </header>
      {empty ? (
        <MktEmpty head="아직 쌓인 숫자가 없어요">수집이 시작되면 하루에 한 점씩 쌓여요.</MktEmpty>
      ) : (
        <>
          <div className="tb-mkt-ro">
            <span className="tb-readout">
              <span>{dl}</span>
              <b>
                {n0(v)}
                {unit}
              </b>
              <Gain v={diffOf(v, pv)} unit={unit} />
              <span>{per}보다</span>
            </span>
          </div>
          <MktLine points={pts} name={name} unit={unit} sel={i} onSel={setSel} height={height} />
        </>
      )}
    </>
  );
}

/* ---------- 창 (2차 모양). body 에 그리되 .tb 안이라 공용 버튼 · 입력 모양이 먹는다 ---------- */
export function MktDialog({
  title,
  onClose,
  children,
  foot,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  foot?: ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', key);
    const t = setTimeout(() => box.current?.querySelector<HTMLElement>('[data-first], textarea, input, button')?.focus(), 0);
    return () => {
      document.removeEventListener('keydown', key);
      clearTimeout(t);
      back?.focus?.();
    };
  }, []);
  if (!host) return null;
  return createPortal(
    <div
      className="tb tb-mkt-dlg-bg"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close.current();
      }}
    >
      <div ref={box} className={`tb-mkt-dlg ${wide ? 'is-wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={id}>
        <header className="tb-mkt-dlg-h">
          <h2 id={id}>{title}</h2>
          <button type="button" className="tb-mkt-x" aria-label="닫기" onClick={() => close.current()}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <div className="tb-mkt-dlg-b">{children}</div>
        {foot ? <footer className="tb-mkt-dlg-f">{foot}</footer> : null}
      </div>
    </div>,
    host,
  );
}

/* ---------- 뼈대: 조절 줄 → 대표 숫자 | 그림 → 패널 ---------- */
const SKB = [46, 62, 38, 74, 55, 88, 60, 42, 70, 52, 80, 66];
export function MktSkN({ label = '불러오는 중', rows = 5 }: { label?: string; rows?: number }) {
  return (
    <SkWrap label={label} className="tb-mkt-sk">
      <div className="tb-mkt-sk-c">
        <Sk w={220} h={36} r={8} />
        <Sk w={180} h={16} />
      </div>
      <div className="tb-panel tb-mkt-sk-h">
        <div>
          <Sk w={140} h={14} />
          <Sk w={200} h={48} r={8} />
          <Sk w={160} h={14} />
          <Sk w="100%" h={12} style={{ marginTop: 24 }} />
          <Sk w="92%" h={12} />
          <Sk w="86%" h={12} />
          <Sk w="74%" h={12} />
        </div>
        <div>
          <Sk w={160} h={18} />
          <div className="tb-mkt-sk-b">
            {SKB.map((h, i) => (
              <Sk key={i} h={`${h}%`} r={4} />
            ))}
          </div>
        </div>
      </div>
      <div className="tb-panel tb-mkt-sk-l">
        <Sk w={180} h={18} />
        {Array.from({ length: rows }, (_, i) => (
          <Sk key={i} w={['92%', '84%', '96%', '78%', '88%'][i % 5]} h={16} />
        ))}
      </div>
    </SkWrap>
  );
}

/* ---------- 맥미니 수집기 상태 (네이버 리뷰 · 카카오톡 친구 수를 가져온다). 화면마다 한 번 ---------- */
export type CollectorStatus = { configured: boolean; workers: { name: string; minutesAgo: number | null }[]; queued: number; failed24h: number };
let COL: Promise<CollectorStatus | null> | null = null;
export function useCollector() {
  const [s, setS] = useState<CollectorStatus | null>(null);
  useEffect(() => {
    COL ??= api<CollectorStatus>('collector/status').catch(() => null);
    void COL.then(setS);
  }, []);
  return s;
}
/** 수집기 마지막 연락 (분). 없으면 null */
export function collectorAgo(c: CollectorStatus | null) {
  const w = (c?.workers ?? []).filter((x) => !/-ai$/.test(x.name)).sort((a, b) => (a.minutesAgo ?? 1e9) - (b.minutesAgo ?? 1e9))[0];
  return w?.minutesAgo ?? null;
}
/** 수집기 설명 한 줄 (기존 화면과 같은 문구) */
export function collectorNote(c: CollectorStatus | null) {
  if (!c) return '네이버 리뷰는 하루 세 번(8 · 13 · 20시), 리뷰 수 · 별점은 30분마다 맥미니 수집기가 가져와요.';
  if (!c.configured) return '맥미니 수집기가 설정되지 않았어요 (서버 COLLECTOR_TOKEN). 그 전에는 리뷰 붙여넣기로 넣을 수 있어요.';
  const m = collectorAgo(c);
  if (m == null || m > 60) return `맥미니 수집기 연락 없음${m != null ? ` (${m >= 120 ? Math.round(m / 60) + '시간' : m + '분'} 전)` : ''}. 맥미니가 켜져 있는지 확인해 주세요.`;
  return `맥미니 수집기 연결됨 (${m < 1 ? '방금' : m + '분 전'} 연락) · 리뷰 하루 세 번(8 · 13 · 20시) · 리뷰 수 · 별점 30분마다${c.failed24h ? ` · 24시간 실패 ${c.failed24h}건` : ''}`;
}

/** 폰 폭(~860px)인지. 2차 틀 모바일 기준과 같은 선 */
export function usePhone() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 860px)');
    const f = () => setOn(mq.matches);
    f();
    mq.addEventListener('change', f);
    return () => mq.removeEventListener('change', f);
  }, []);
  return on;
}
