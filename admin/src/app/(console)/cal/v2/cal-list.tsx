'use client';

import { useState } from 'react';
import { DOW, dayItems, dow, KIND_NAME, md, mdwLong, type Item } from './cal-model';
import { IcPlus, Mark, SyncWarn, type OnItem } from './cal-ui';

/* =====================================================================
 * 일정 보기: 그 달에 일정이 있는 날만 날짜 순으로. 지난 날은 옅게, 오늘은 표시
 * ===================================================================== */
export function ListView({
  ym,
  td,
  items,
  onItem,
  onCreate,
  onDay,
  hid,
}: {
  ym: string;
  td: string;
  items: Item[];
  onItem: OnItem;
  onCreate: (ds: string) => void;
  onDay: (ds: string) => void;
  hid?: boolean;
}) {
  const [past, setPast] = useState(false);
  const dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
  const all = Array.from({ length: dim }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)
    .map((ds) => ({ ds, L: dayItems(items, ds) }))
    .filter((x) => x.L.length);
  // 이번 달이면 지난 날은 접어 두고 오늘부터 보여 준다 (펼칠 수 있음)
  const gone = ym === td.slice(0, 7) ? all.filter((x) => x.ds < td) : [];
  const days = past ? all : all.filter((x) => !gone.includes(x));
  const goneN = gone.reduce((n, x) => n + x.L.length, 0);
  if (!all.length)
    return (
      <div className="tb-panel tb-cal-li is-empty">
        <p className="tb-cal-none">
          {Number(ym.slice(5))}월에는 {hid ? '보이는 ' : ''}일정이 없어요
          <span>{hid ? '위에서 숨긴 범주를 다시 켜면 보여요' : '오른쪽 위 일정 만들기로 넣을 수 있어요'}</span>
        </p>
        <button type="button" className="tb-btn" onClick={() => onCreate(td.slice(0, 7) === ym ? td : `${ym}-01`)}>
          <IcPlus />
          일정 만들기
        </button>
      </div>
    );
  return (
    <div className="tb-panel tb-cal-li">
      {gone.length ? (
        <button type="button" className="tb-cal-li-past" aria-expanded={past} onClick={() => setPast((v) => !v)}>
          <span>
            지난 일정 {goneN}건 · {md(gone[0].ds)} – {md(gone[gone.length - 1].ds)}
          </span>
          <span className="a">{past ? '접기' : '펼치기'}</span>
        </button>
      ) : null}
      {days.length ? null : <p className="tb-cal-none">이번 달에 남은 일정이 없어요</p>}
      {days.map(({ ds, L }) => (
        <section key={ds} className={`tb-cal-li-d ${ds === td ? 'is-today' : ''} ${ds < td ? 'is-past' : ''}`} aria-label={`${mdwLong(ds)} 일정 ${L.length}건`}>
          <button type="button" className={`tb-cal-li-n ${dow(ds) === 0 ? 'is-sun' : ''}`} onClick={() => onDay(ds)} aria-label={`${mdwLong(ds)} 하루 보기`}>
            <span className="n">{Number(ds.slice(8))}</span>
            <span className="w">
              {DOW[dow(ds)]}
              {ds === td ? ' · 오늘' : ''}
            </span>
          </button>
          <ul>
            {L.map((it) => (
              <li key={it.key}>
                <button type="button" className={`tb-cal-li-r is-${it.cat}`} onClick={(e) => onItem(it, e.currentTarget)}>
                  <span className="tm">{it.t0 && !it.bar ? `${it.t0} – ${it.t1}` : it.cat === 'hq' ? (it.d1 > it.d0 ? `${md(it.d0)} – ${md(it.d1)}` : '종일') : '마감'}</span>
                  <span className="t">
                    <Mark it={it} />
                    <span>{it.title}</span>
                    <SyncWarn it={it} />
                  </span>
                  <span className="s">{it.cat === 'hq' ? (it.loc ?? '') : KIND_NAME[it.kind]}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
