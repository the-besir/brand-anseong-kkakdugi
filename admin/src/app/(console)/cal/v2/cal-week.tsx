'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { DOW, H0, H1, dayBlocks, dayItems, dow, hourLabel, layoutWeek, mdwLong, type Item } from './cal-model';
import { DayAgenda, IcPlus, Mark, SyncWarn, type OnItem } from './cal-ui';

/* =====================================================================
 * 주 · 일 보기 시안 두 개 (선택지 cal_week)
 *   A 시간표: 시간 칸 위에 일정 길이만큼 블록. 일 보기는 시간표 옆에 그날 일정 자세히
 *   B 요일 칸: 시간 칸 없이 요일마다 일정 목록. 일 보기는 목록만 크게
 * ===================================================================== */

export interface WeekProps {
  days: string[];
  td: string;
  items: Item[];
  onItem: OnItem;
  onCreate: (ds: string, tm?: string) => void;
  onDay: (ds: string) => void;
  /** 위에서 숨긴 범주가 있는지 */
  hid?: boolean;
}

const PX = 48; // 한 시간 높이
const HOURS = Array.from({ length: H1 - H0 }, (_, i) => H0 + i);
const nowMin = () => {
  const d = new Date();
  const h = Number(d.toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;
  return h * 60 + d.getMinutes();
};

/* ---------- 머리줄: 요일 · 날짜 (누르면 하루 보기) ---------- */
function Head({ days, td, onDay }: { days: string[]; td: string; onDay: (ds: string) => void }) {
  return (
    <div className="tb-cal-tg-h" role="row">
      <span className="g" />
      {days.map((ds) => (
        <button key={ds} type="button" role="columnheader" className={`${ds === td ? 'is-today' : ''} ${dow(ds) === 0 ? 'is-sun' : ''}`} onClick={() => onDay(ds)} aria-label={`${mdwLong(ds)} 하루 보기`}>
          <span className="w">{DOW[dow(ds)]}</span>
          <span className="n">{Number(ds.slice(8))}</span>
        </button>
      ))}
    </div>
  );
}

/* ---------- 종일 줄: 여러 날 막대 + 앱 마감 (세 줄까지, 넘치면 +N) ---------- */
function AllDay({ days, td, items, onItem, onDay }: { days: string[]; td: string; items: Item[]; onItem: OnItem; onDay: (ds: string) => void }) {
  const S = 3;
  // 주 보기는 7일, 일 보기는 1일. 하루짜리도 같은 계산을 쓰려고 빈 칸을 채운다
  const pad = days.length === 7 ? days : [...days, ...Array.from({ length: 7 - days.length }, (_, i) => `9999-12-${String(i + 1).padStart(2, '0')}`)];
  const L = items.filter((x) => x.bar && x.d0 <= days[days.length - 1] && x.d1 >= days[0]);
  const { segs, more } = layoutWeek(pad, L, S);
  const lanes = Math.max(1, ...segs.map((s) => s.lane + 1), more.some((n) => n) ? S : 0);
  return (
    <div className="tb-cal-tg-a" style={{ gridTemplateRows: `repeat(${lanes}, 24px)` }}>
      <span className="g" style={{ gridRow: `1 / span ${lanes}` }}>
        종일
      </span>
      {days.map((ds, c) => (
        <span key={ds} className="bg" style={{ gridColumn: c + 2, gridRow: `1 / span ${lanes}` }} />
      ))}
      {segs
        .filter((s) => s.c0 < days.length)
        .map((s) => (
          <button
            key={`${s.it.key}-${s.c0}`}
            type="button"
            className={`tb-cal-ev is-bar is-${s.it.cat} ${s.it.d1 < td ? 'is-past' : ''} ${s.from ? 'is-from' : ''} ${s.to ? 'is-to' : ''}`}
            style={{ gridColumn: `${s.c0 + 2} / ${Math.min(s.c1, days.length - 1) + 3}`, gridRow: s.lane + 1 }}
            title={s.it.title}
            onClick={(e) => onItem(s.it, e.currentTarget)}
          >
            <Mark it={s.it} />
            <span className="t">{days.length === 1 ? s.it.title : s.it.short}</span>
          </button>
        ))}
      {more.slice(0, days.length).map((n, c) =>
        n ? (
          <button key={c} type="button" className="tb-cal-more" style={{ gridColumn: c + 2, gridRow: S }} onClick={() => onDay(days[c])}>
            +{n}개 더
          </button>
        ) : null,
      )}
    </div>
  );
}

/* ---------- A 시간표 ---------- */
export function TimeGrid({ days, td, items, onItem, onCreate, onDay }: WeekProps) {
  const body = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(nowMin);
  useEffect(() => {
    const t = setInterval(() => setNow(nowMin()), 60_000);
    return () => clearInterval(t);
  }, []);
  // 처음 열 때 오전 9시 (오늘이 보이면 지금 한 시간 전)부터 보이게
  const first = days[0];
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const h = days.includes(td) ? Math.max(H0, Math.min(Math.floor(nowMin() / 60) - 1, 17)) : 9;
    el.scrollTop = (h - H0) * PX;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, days.length]);
  const slot = (e: MouseEvent<HTMLDivElement>, ds: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    const hh = Math.floor((e.clientY - r.top) / PX) + H0;
    onCreate(ds, `${String(Math.min(23, hh)).padStart(2, '0')}:00`);
  };
  const one = days.length === 1;
  return (
    <div className={`tb-cal-tg ${one ? 'is-one' : ''}`} style={{ ['--cols' as string]: days.length }}>
      <Head days={days} td={td} onDay={onDay} />
      <AllDay days={days} td={td} items={items} onItem={onItem} onDay={onDay} />
      <div className="tb-cal-tg-b" ref={body}>
        <div className="tb-cal-tg-ax" aria-hidden="true">
          {HOURS.map((h) => (
            <span key={h}>{h === H0 ? '' : hourLabel(h)}</span>
          ))}
        </div>
        {days.map((ds, i) => (
          <div key={ds} className={`tb-cal-tg-c ${ds < td ? 'is-past' : ''}`} style={{ gridColumn: i + 2 }} onClick={(e) => slot(e, ds)}>
            {dayBlocks(items, ds).map((b) => {
              const it = b.it;
              const h = ((b.bot - b.top) / 60) * PX;
              return (
                <button
                  key={it.key}
                  type="button"
                  className={`tb-cal-blk ${it.d1 < td || ds < td ? 'is-past' : ''} ${h < 40 ? 'is-short' : ''}`}
                  style={{
                    top: ((b.top - H0 * 60) / 60) * PX + 1,
                    height: Math.max(22, h - 2),
                    left: `calc(${(b.col / b.cols) * 100}% + 2px)`,
                    width: `calc(${100 / b.cols}% - 4px)`,
                  }}
                  title={`${it.t0} – ${it.t1} ${it.title}${it.loc ? ` · ${it.loc}` : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onItem(it, e.currentTarget);
                  }}
                >
                  <span className="t">
                    <Mark it={it} />
                    <span>{it.title}</span>
                    <SyncWarn it={it} />
                  </span>
                  <span className="s">
                    {it.t0}
                    <span className="e"> – {it.t1}</span>
                    {one && it.loc ? ` · ${it.loc}` : ''}
                  </span>
                </button>
              );
            })}
            {ds === td && now >= H0 * 60 ? <i className="tb-cal-now" style={{ top: ((now - H0 * 60) / 60) * PX }} aria-hidden="true" /> : null}
          </div>
        ))}
        <div className="tb-cal-tg-ln" aria-hidden="true">
          {HOURS.slice(1).map((h) => (
            <i key={h} style={{ top: (h - H0) * PX }} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- B 요일 칸 ---------- */
export function WeekCols({ days, td, items, onItem, onCreate, onDay }: WeekProps) {
  return (
    <div className="tb-cal-wl">
      {days.map((ds) => {
        const L = dayItems(items, ds);
        return (
          <section key={ds} className={`tb-cal-wl-c ${ds === td ? 'is-today' : ''} ${ds < td ? 'is-past' : ''}`} aria-label={`${mdwLong(ds)} 일정 ${L.length}건`}>
            <header>
              <button type="button" className={`tb-cal-wl-d ${dow(ds) === 0 ? 'is-sun' : ''}`} onClick={() => onDay(ds)} aria-label={`${mdwLong(ds)} 하루 보기`}>
                <span className="w">{DOW[dow(ds)]}</span>
                <span className="n">{Number(ds.slice(8))}</span>
              </button>
              <span className="c">{L.length ? `${L.length}건` : ''}</span>
            </header>
            <ul>
              {L.map((it) => (
                <li key={it.key}>
                  <button type="button" className={`tb-cal-wl-r is-${it.cat} ${it.bar ? 'is-bar' : ''}`} title={it.title} onClick={(e) => onItem(it, e.currentTarget)}>
                    <span className="tm">{it.t0 && !it.bar ? `${it.t0} – ${it.t1}` : it.cat === 'hq' ? '종일' : '마감'}</span>
                    <span className="t">
                      <Mark it={it} />
                      <span>{it.bar ? it.short : it.title}</span>
                      <SyncWarn it={it} />
                    </span>
                    {it.loc && !it.bar ? <span className="s">{it.loc}</span> : null}
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="tb-cal-wl-add" onClick={() => onCreate(ds)} aria-label={`${mdwLong(ds)} 일정 만들기`}>
              <IcPlus />
              {L.length ? '' : '일정 없음'}
            </button>
          </section>
        );
      })}
    </div>
  );
}

/* ---------- 일 보기 ---------- */
export function DayView({
  v,
  ds,
  td,
  items,
  onItem,
  onCreate,
  onDay,
  hid,
  extra,
}: Omit<WeekProps, 'days'> & {
  v: string;
  ds: string;
  /** 옆 목록 아래에 더 둘 것 (다가오는 마감) */
  extra?: ReactNode;
}) {
  if (v === 'b')
    return (
      <div className="tb-panel tb-cal-dayb">
        <DayAgenda ds={ds} td={td} items={items} onItem={onItem} onCreate={(d) => onCreate(d)} big hid={hid} hint="오른쪽 위 '일정' 단추로 만들 수 있어요" />
      </div>
    );
  return (
    <div className="tb-cal-daya">
      <TimeGrid days={[ds]} td={td} items={items} onItem={onItem} onCreate={onCreate} onDay={onDay} />
      <aside className="tb-panel tb-cal-dside">
        <DayAgenda ds={ds} td={td} items={items} onItem={onItem} onCreate={(d) => onCreate(d)} big hid={hid} hint="왼쪽 시간 칸을 누르면 그 시간에 만들어요" />
        {extra}
      </aside>
    </div>
  );
}
