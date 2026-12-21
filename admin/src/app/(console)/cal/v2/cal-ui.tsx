'use client';

import { storeShort } from '@/design/brand';
import type { CalStore } from '../cal-utils';
import { dDiff, dayItems, dLabelD, dueLv, KIND_NAME, md, mdw, mdwLong, type Due, type Item } from './cal-model';

/* ---------- 작은 그림 ---------- */
export const IcPlus = ({ light }: { light?: boolean }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="tb-cal-ic" style={light ? { color: 'var(--white)' } : undefined}>
    <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
  </svg>
);
export const IcOut = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="tb-cal-ic">
    <path d="M9 3h4v4M13 3L7.5 8.5M11 9.5V12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h2.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>
);
export const IcX = () => (
  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" className="tb-cal-ic">
    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" fill="none" />
  </svg>
);

/** 범주 표시: 본사 일정은 구글 캘린더 색 점, 앱이 넣은 마감은 마름모 */
export function Mark({ it }: { it: Pick<Item, 'cat' | 'col'> }) {
  return it.cat === 'hq' ? (
    <i className="tb-cal-dot" style={{ background: it.col }} aria-hidden="true" />
  ) : (
    <i className={`tb-cal-dia is-${it.cat}`} aria-hidden="true" />
  );
}

/** 구글 캘린더에 넣지 못한 본사 일정 표시 (주황 세모 · 모양으로도 구분) */
export function SyncWarn({ it }: { it: Pick<Item, 'ev'> }) {
  if (!it.ev?.syncError) return null;
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" className="tb-cal-sw" role="img" aria-label="구글 캘린더에 못 넣음">
      <title>{`구글 캘린더에 못 넣었어요 · ${it.ev.syncError}`}</title>
      <path d="M6 1.2 11 10.4H1z" fill="currentColor" />
      <path d="M6 4.6v2.6" stroke="var(--white)" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="6" cy="8.7" r=".75" fill="var(--white)" />
    </svg>
  );
}

export type OnItem = (it: Item, el: HTMLElement) => void;

/** 한 줄 아래 설명: 본사 일정은 끝나는 시간 · 장소, 앱 마감은 남은 날 · 종류 */
function sub(it: Item, td: string) {
  if (it.cat !== 'hq') return `${dLabelD(dDiff(td, it.d0))} · ${KIND_NAME[it.kind]}`;
  const s = [it.t1 ? `${it.t1}까지` : it.d1 > it.d0 ? `${md(it.d0)} – ${md(it.d1)}` : '', it.loc].filter(Boolean);
  return s.join(' · ');
}

/* ---------- 고른 날 일정 (월 보기 옆 목록 · 일 보기) ---------- */
export function DayAgenda({
  ds,
  td,
  items,
  onItem,
  onCreate,
  onDay,
  big,
  hint = '날짜를 한 번 더 누르면 바로 만들 수 있어요',
  hid,
}: {
  ds: string;
  td: string;
  items: Item[];
  onItem: OnItem;
  onCreate: (ds: string) => void;
  /** 하루 보기로 (없으면 버튼을 숨긴다) */
  onDay?: (ds: string) => void;
  /** 설명까지 보이는 큰 목록 */
  big?: boolean;
  /** 비었을 때 덧붙이는 말 */
  hint?: string;
  /** 위에서 숨긴 범주가 있는지 (비었을 때 말을 바꾼다) */
  hid?: boolean;
}) {
  const L = dayItems(items, ds);
  const d = dDiff(td, ds);
  return (
    <section className={`tb-cal-ag ${big ? 'is-big' : ''}`} aria-label={`${mdwLong(ds)} 일정`}>
      <header className="tb-cal-ag-h">
        <h3>{mdwLong(ds)}</h3>
        <span className={`tb-cal-ag-d ${d === 0 ? 'is-today' : ''}`}>{d === 0 ? '오늘' : d > 0 ? `${d}일 뒤` : `${-d}일 전`}</span>
        <span className="tb-grow" />
        {onDay ? (
          <button type="button" className="tb-btn tb-btn-text" onClick={() => onDay(ds)}>
            하루 보기
          </button>
        ) : null}
        <button type="button" className="tb-btn tb-cal-add" onClick={() => onCreate(ds)}>
          <IcPlus />
          일정
        </button>
      </header>
      {L.length ? (
        <ul className="tb-cal-ag-l">
          {L.map((it) => (
            <li key={it.key}>
              <button type="button" className={`tb-cal-ag-r is-${it.cat} ${it.d1 < td ? 'is-past' : ''}`} onClick={(e) => onItem(it, e.currentTarget)}>
                <span className="tm">{it.t0 && !it.bar ? it.t0 : it.cat === 'hq' ? '종일' : '마감'}</span>
                <span className="bd">
                  <span className="t">
                    <Mark it={it} />
                    <span>{it.title}</span>
                  </span>
                  <span className="s">{sub(it, td)}</span>
                  {it.ev?.syncError ? (
                    <span className="w">
                      <SyncWarn it={it} />
                      구글 캘린더에 못 넣었어요
                    </span>
                  ) : null}
                  {big && it.ev?.description ? <span className="x">{it.ev.description}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-cal-none">
          {hid ? '보이는 일정이 없어요' : '일정이 없어요'}
          <span>{hid ? '위에서 숨긴 범주를 다시 켜면 보여요' : hint}</span>
        </p>
      )}
    </section>
  );
}

/* ---------- 다가오는 마감: 옆 목록용 두 줄 ---------- */
export function DueMini({
  L,
  max,
  onGo,
  onAll,
  lapsed = [],
  onLapsed,
}: {
  L: Due[];
  max: number;
  onGo: (ds: string) => void;
  onAll: () => void;
  /** 계약 기간이 이미 지난 가맹점 (갱신했는데 기간을 안 고쳤거나, 정말 끝난 곳) */
  lapsed?: CalStore[];
  onLapsed?: () => void;
}) {
  return (
    <section className="tb-cal-dm" aria-label="다가오는 마감">
      <header className="tb-cal-dm-h">
        <h3>다가오는 마감</h3>
        <span>{L.length ? `${L.length}건` : '없어요'}</span>
        <span className="tb-grow" />
        {L.length > max ? (
          <button type="button" className="tb-btn tb-btn-text" onClick={onAll}>
            모두 보기
          </button>
        ) : null}
      </header>
      {lapsed.length ? (
        <button type="button" className="tb-cal-lapse" onClick={onLapsed} title="달력 아래 '가맹계약 만료'에서 기간을 확인해요">
          <span className="r1">
            <span className="tb-lv is-risk">기간 지남</span>
            <span>가맹계약 {lapsed.length}곳</span>
          </span>
          <span className="r2">{lapsed.map((s) => storeShort(s.name)).join(' · ')}</span>
          <span className="r3">갱신했다면 계약서에 새 기간을 넣어 주세요</span>
        </button>
      ) : null}
      {L.length ? (
        <ul className="tb-cal-dm-l">
          {L.slice(0, max).map((x) => (
            <li key={x.date + x.title}>
              <button type="button" onClick={() => onGo(x.date)} title={x.title}>
                <span className="r1">
                  <span className={`tb-lv ${dueLv(x.d)}`}>{dLabelD(x.d)}</span>
                  <span>{mdw(x.date)}</span>
                </span>
                <span className="r2">
                  <Mark it={{ cat: x.cat }} />
                  <span>{x.short}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-cal-none">75일 안에 정해진 마감이 없어요</p>
      )}
    </section>
  );
}
