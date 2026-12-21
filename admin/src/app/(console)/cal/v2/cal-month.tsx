'use client';

import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  DOW,
  DUE_DAYS,
  addDays,
  addYm,
  dDiff,
  dLabelD,
  dayItems,
  dow,
  dueLv,
  layoutWeek,
  md,
  mdw,
  mdwLong,
  monthDays,
  type Due,
  type Item,
  type Seg,
} from './cal-model';
import type { CalStore } from '../cal-utils';
import { DayAgenda, DueMini, Mark, SyncWarn, type OnItem } from './cal-ui';

/* =====================================================================
 * 월 보기 시안 세 개 (선택지 cal_month)
 *   A 달력 + 옆 목록: 칸에는 점 + 이름, 오른쪽에 고른 날 일정과 다가오는 마감
 *   B 마감 띠 + 큰 달력: 위에 앞으로 75일 마감을 날짜 위치대로, 달력은 폭 전체 (칸에 시간까지)
 *   C 점 달력 + 하루 목록: 칸에는 점 · 마름모만, 고른 날 일정을 오른쪽에 크게
 * ===================================================================== */

export interface MonthProps {
  ym: string;
  td: string;
  items: Item[];
  dues: Due[];
  sel: string;
  onSel: (ds: string) => void;
  onItem: OnItem;
  onCreate: (ds: string) => void;
  onDay: (ds: string) => void;
  onGoDue: (ds: string) => void;
  onAllDue: () => void;
  /** 위에서 숨긴 범주가 있는지 */
  hid: boolean;
  /** 계약 기간이 이미 지난 가맹점 (옆 목록 맨 위에 경고) */
  lapsed: CalStore[];
  onLapsed: () => void;
}

/** 고른 날: 고른 게 이 달이 아니면 오늘(이 달이면) 또는 1일 */
const curDay = (p: MonthProps) => (p.sel && p.sel.slice(0, 7) === p.ym ? p.sel : p.td.slice(0, 7) === p.ym ? p.td : `${p.ym}-01`);

/* ---------- 큰 달력 (A · B 같이 씀) ---------- */
function Chip({ s, td, time, onItem }: { s: Seg; td: string; time: boolean; onItem: OnItem }) {
  const it = s.it;
  return (
    <button
      type="button"
      className={`tb-cal-ev is-${it.cat} ${it.bar ? 'is-bar' : ''} ${it.d1 < td ? 'is-past' : ''} ${s.from ? 'is-from' : ''} ${s.to ? 'is-to' : ''}`}
      style={{ gridColumn: `${s.c0 + 1} / ${s.c1 + 2}`, gridRow: s.lane + 2 }}
      title={it.t0 ? `${it.t0} ${it.title}` : it.title}
      onClick={(e) => {
        e.stopPropagation();
        onItem(it, e.currentTarget);
      }}
    >
      <Mark it={it} />
      {time && it.t0 && !it.bar ? <span className="tm">{it.t0}</span> : null}
      <span className="t">{it.short}</span>
      <SyncWarn it={it} />
    </button>
  );
}

function BigMonth({
  p,
  time,
  sel,
  onCell,
}: {
  p: MonthProps;
  /** 칸에 시작 시간까지 (폭이 넓을 때) */
  time: boolean;
  sel?: string;
  onCell: (ds: string) => void;
}) {
  const weeks = monthDays(p.ym);
  const S = weeks.length > 5 ? 3 : 4;
  return (
    <div className="tb-cal-m" role="grid" aria-label={`${Number(p.ym.slice(5))}월 달력`}>
      <div className="tb-cal-mh" role="row">
        {DOW.map((w, i) => (
          <span key={w} role="columnheader" className={i === 0 ? 'is-sun' : ''}>
            {w}
          </span>
        ))}
      </div>
      {weeks.map((days) => {
        const { segs, more } = layoutWeek(days, p.items, S);
        return (
          <div key={days[0]} className="tb-cal-w" role="row" style={{ gridTemplateRows: `28px repeat(${S}, 24px) 4px` }}>
            {days.map((ds, c) => (
              <div
                key={ds}
                role="gridcell"
                aria-selected={sel ? ds === sel : undefined}
                className={`tb-cal-d ${ds.slice(0, 7) !== p.ym ? 'is-out' : ''} ${ds === sel ? 'is-sel' : ''}`}
                style={{ gridColumn: c + 1 }}
                onClick={() => onCell(ds)}
              >
                <button
                  type="button"
                  className={`tb-cal-dn ${ds === p.td ? 'is-today' : ''} ${dow(ds) === 0 ? 'is-sun' : ''}`}
                  aria-label={`${mdwLong(ds)} 하루 보기`}
                  onClick={(e) => {
                    e.stopPropagation();
                    p.onDay(ds);
                  }}
                >
                  {Number(ds.slice(8)) === 1 ? `${Number(ds.slice(5, 7))}월 1일` : Number(ds.slice(8))}
                </button>
              </div>
            ))}
            {segs.map((s) => (
              <Chip key={`${s.it.key}-${s.c0}`} s={s} td={p.td} time={time} onItem={p.onItem} />
            ))}
            {more.map((n, c) =>
              n ? (
                <button
                  key={c}
                  type="button"
                  className="tb-cal-more"
                  style={{ gridColumn: c + 1, gridRow: S + 1 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    p.onDay(days[c]);
                  }}
                >
                  +{n}개 더
                </button>
              ) : null,
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- A 달력 + 옆 목록 ---------- */
export function MonthA(p: MonthProps) {
  const cur = curDay(p);
  return (
    <div className="tb-cal-a">
      <BigMonth p={p} time={false} sel={cur} onCell={(ds) => (ds === cur ? p.onCreate(ds) : p.onSel(ds))} />
      <aside className="tb-cal-rail" aria-label="고른 날과 다가오는 마감">
        <DayAgenda ds={cur} td={p.td} items={p.items} onItem={p.onItem} onCreate={p.onCreate} hid={p.hid} />
        <DueMini L={p.dues} max={5} onGo={p.onGoDue} onAll={p.onAllDue} lapsed={p.lapsed} onLapsed={p.onLapsed} />
      </aside>
    </div>
  );
}

/* ---------- B 마감 띠 + 큰 달력 ---------- */
/** 글자 폭 어림 (13px 기준): 한글 13 · 숫자 · 영문 8 · 기호 4 */
const textW = (s: string) => [...s].reduce((w, ch) => w + (/[가-힣]/.test(ch) ? 13 : /[0-9A-Za-z]/.test(ch) ? 8 : ch === ' ' ? 4 : 5), 0);

function DueStrip({ L, td, onGo }: { L: Due[]; td: string; onGo: (ds: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const end = addDays(td, DUE_DAYS);
  const x = (ds: string) => (dDiff(td, ds) / DUE_DAYS) * w;
  // 달 눈금
  const ticks: { ds: string; l: string }[] = [];
  for (let ym = addYm(td.slice(0, 7), 1); `${ym}-01` <= end; ym = addYm(ym, 1)) ticks.push({ ds: `${ym}-01`, l: `${Number(ym.slice(5))}월` });
  // 이름표: 겹치지 않게 줄을 나눈다 (오른쪽 끝에 가까우면 왼쪽으로 편다)
  const labels = useMemo(() => {
    const lanes: number[][] = [];
    return L.map((d) => {
      const lw = 44 + textW(d.short) + 20;
      const cx = x(d.date);
      const left = cx + lw > w ? cx - lw : cx;
      let lane = 0;
      while ((lanes[lane] ?? []).some((r) => left < r)) lane++;
      lanes[lane] = [...(lanes[lane] ?? []), left + lw + 8];
      return { d, left: Math.max(0, left), lane, flip: left < cx, cx };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, w, td]);
  const lanes = Math.max(1, ...labels.map((l) => l.lane + 1));
  return (
    <section className="tb-panel tb-cal-strip" aria-label={`앞으로 ${DUE_DAYS}일 마감`}>
      <header className="tb-cal-strip-h">
        <h2>앞으로 {DUE_DAYS}일 마감</h2>
        <p>
          {L.length ? `${L.length}건` : '없어요'} · 오늘 {md(td)}부터 {md(end)}까지 · 누르면 그 날로 가요
        </p>
      </header>
      <div className="tb-cal-strip-b" ref={box} style={{ height: 36 + lanes * 28 }}>
        <div className="tb-cal-strip-ax" aria-hidden="true">
          <span className="tb-cal-strip-t is-now" style={{ left: 0 }}>
            오늘
          </span>
          {ticks.map((t) => (
            <span key={t.ds} className="tb-cal-strip-t" style={{ left: x(t.ds) }}>
              {t.l}
            </span>
          ))}
        </div>
        {w
          ? labels.map(({ d, left, lane, flip, cx }) => (
              <div key={d.date + d.title}>
                <i className={`tb-cal-strip-m is-${d.cat}`} style={{ left: cx }} aria-hidden="true" />
                <i className="tb-cal-strip-s" style={{ left: cx, height: 4 + lane * 28 }} aria-hidden="true" />
                <button
                  type="button"
                  className={`tb-cal-strip-l ${flip ? 'is-flip' : ''}`}
                  style={{ left, top: 36 + lane * 28 }}
                  title={`${mdw(d.date)} · ${d.title}`}
                  onClick={() => onGo(d.date)}
                >
                  <span className={`tb-lv ${dueLv(d.d)}`}>{dLabelD(d.d)}</span>
                  <span className="t">{d.short}</span>
                </button>
              </div>
            ))
          : null}
      </div>
    </section>
  );
}

export function MonthB(p: MonthProps) {
  return (
    <div className="tb-cal-b">
      <DueStrip L={p.dues} td={p.td} onGo={p.onGoDue} />
      {/* 옛 화면처럼 칸을 누르면 바로 그 날 일정 만들기 */}
      <BigMonth p={p} time onCell={p.onCreate} />
    </div>
  );
}

/* ---------- C 점 달력 + 하루 목록 ---------- */
function DotCell({ ds, p, cur, onClick }: { ds: string; p: MonthProps; cur: string; onClick: (ds: string) => void }) {
  const L = dayItems(p.items, ds);
  const due = L.filter((x) => x.cat !== 'hq');
  const hq = L.filter((x) => x.cat === 'hq');
  const shown = [...due, ...hq].slice(0, 5);
  const tint = due.some((x) => x.cat === 'law') ? 'is-law' : due.length ? 'is-tax' : '';
  return (
    <button
      type="button"
      role="gridcell"
      aria-selected={ds === cur}
      aria-label={`${mdwLong(ds)} · 일정 ${L.length}건${due.length ? ` · 마감 ${due.length}건` : ''}`}
      className={`tb-cal-dc ${ds.slice(0, 7) !== p.ym ? 'is-out' : ''} ${ds === cur ? 'is-sel' : ''} ${tint}`}
      onClick={() => onClick(ds)}
    >
      <span className={`tb-cal-dn ${ds === p.td ? 'is-today' : ''} ${dow(ds) === 0 ? 'is-sun' : ''}`}>{Number(ds.slice(8))}</span>
      {L.length ? (
        <span className="tb-cal-dc-k">
          {shown.map((it) => (
            <Mark key={it.key} it={it} />
          ))}
          {L.length > shown.length ? <span className="n">+{L.length - shown.length}</span> : null}
        </span>
      ) : null}
      {due.length ? <span className="tb-cal-dc-t">{due[0].short}</span> : null}
    </button>
  );
}

export function MonthC(p: MonthProps) {
  const cur = curDay(p);
  const weeks = monthDays(p.ym);
  return (
    <div className="tb-cal-cc">
      <div className="tb-cal-m is-dot" role="grid" aria-label={`${Number(p.ym.slice(5))}월 달력`}>
        <div className="tb-cal-mh" role="row">
          {DOW.map((w, i) => (
            <span key={w} role="columnheader" className={i === 0 ? 'is-sun' : ''}>
              {w}
            </span>
          ))}
        </div>
        {weeks.map((days) => (
          <div key={days[0]} className="tb-cal-dw" role="row">
            {days.map((ds) => (
              <DotCell key={ds} ds={ds} p={p} cur={cur} onClick={(d) => (d === cur ? p.onCreate(d) : p.onSel(d))} />
            ))}
          </div>
        ))}
        <p className="tb-legend tb-cal-dkey">
          <span>
            <i className="tb-cal-dot is-key" />
            본사 일정
          </span>
          <span>
            <i className="tb-cal-dia is-law" />
            계약 · 법정
          </span>
          <span>
            <i className="tb-cal-dia is-tax" />
            세무 · 로열티
          </span>
          <span>옅은 면 = 마감이 있는 날</span>
        </p>
      </div>
      <div className="tb-panel tb-cal-cside">
        <DayAgenda ds={cur} td={p.td} items={p.items} onItem={p.onItem} onCreate={p.onCreate} onDay={p.onDay} big hid={p.hid} />
        <DueMini L={p.dues} max={3} onGo={p.onGoDue} onAll={p.onAllDue} lapsed={p.lapsed} onLapsed={p.onLapsed} />
      </div>
    </div>
  );
}
