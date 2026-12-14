'use client';

import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import {
  DOW,
  GC_COL,
  GC_CSS,
  GC_NAME,
  addDays,
  addYm,
  appEvents,
  dDiff,
  dLabel,
  dow,
  lawEvents,
  today,
  type CalItem,
  type CalStore,
} from './cal-utils';

type Mode = 'month' | 'week' | 'day' | 'list';
const MODES: [Mode, string][] = [
  ['month', '월'],
  ['week', '주'],
  ['day', '일'],
  ['list', '일정'],
];
const H0 = 7,
  H1 = 24,
  PX = 44;
const HOURS = Array.from({ length: H1 - H0 }, (_, i) => H0 + i);

/** 화면 폭이 좁으면(860px 미만) 기존 본사앱처럼 달력 칸에 막대 + 아래 하루 목록 */
function useMobile() {
  const [mob, setMob] = useState(false);
  useEffect(() => {
    const on = () => setMob(window.innerWidth < 860);
    on();
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return mob;
}

type EditInit = { ds: string; tm?: string };

/** 캘린더: 기존 본사앱 viewCal (월 · 주 · 일 · 일정 보기 + 법정 · 세무 일정 카드) */
export default function CalPage() {
  const [stores, setStores] = useState<CalStore[]>([]);
  const [dueDay, setDueDay] = useState(10);
  const [mode, setMode] = useState<Mode>('month');
  const [day, setDay] = useState(''); // 보고 있는 기준 날짜 (비면 오늘)
  const [sel, setSel] = useState(''); // 월 보기에서 고른 날짜
  const [open, setOpen] = useState<string | null>(null); // 앱 일정 보기
  const [edit, setEdit] = useState<EditInit | null>(null);
  const mob = useMobile();

  useEffect(() => {
    api<CalStore[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message));
    // 로열티 납부일은 정산 설정에서 (정산 권한이 없으면 기본 10일)
    api<{ royaltyDueDay?: number }>('billing/settings')
      .then((s) => s?.royaltyDueDay && setDueDay(s.royaltyDueDay))
      .catch(() => {});
  }, []);

  const td = today();
  const a = day || td;

  // 달마다 앱 일정을 한 번만 만든다
  const evCache = useMemo(() => new Map<string, ReturnType<typeof appEvents>>(), [stores, dueDay]);
  const calEvents = (ds: string): CalItem[] => {
    const ym = ds.slice(0, 7);
    if (!evCache.has(ym)) evCache.set(ym, appEvents(ym, stores, dueDay));
    // 구글 캘린더 일정은 연동이 생기면 여기에 함께 넣는다
    return evCache
      .get(ym)!
      .filter((x) => x.date === ds)
      .map((x) => ({ app: 1 as const, title: x.title, allDay: true, sort: '00', col: x.c === 'yel' ? '#f6bf26' : '#8e24aa' }));
  };

  const go = (ds: string, m?: Mode) => {
    setDay(ds);
    if (m) setMode(m);
  };
  const openItem = (x: CalItem) => {
    if (x.app) setOpen(x.title);
  };

  // ───────── 머리줄
  const yy = Number(a.slice(0, 4)),
    mm = Number(a.slice(5, 7));
  const title =
    mode === 'month'
      ? `${yy}년 ${mm}월`
      : mode === 'week'
        ? (() => {
            const s = addDays(a, -dow(a)),
              e = addDays(s, 6);
            return `${Number(s.slice(5, 7))}월 ${Number(s.slice(8))}일 – ${e.slice(5, 7) !== s.slice(5, 7) ? `${Number(e.slice(5, 7))}월 ` : ''}${Number(e.slice(8))}일`;
          })()
        : mode === 'day'
          ? dLabel(a)
          : `${yy}년 ${mm}월 일정`;
  const step = mode === 'month' || mode === 'list' ? 'm' : mode === 'week' ? 7 : 1;
  const nav = (dir: number) => (step === 'm' ? `${addYm(a.slice(0, 7), dir)}-01` : addDays(a, dir * step));

  const chip = (x: CalItem, key: number) =>
    x.allDay ? (
      <div
        key={key}
        className="gc-ev all"
        style={{ background: x.col }}
        onClick={(e) => {
          e.stopPropagation();
          openItem(x);
        }}
      >
        {x.title}
      </div>
    ) : (
      <div
        key={key}
        className="gc-ev"
        onClick={(e) => {
          e.stopPropagation();
          openItem(x);
        }}
      >
        <i style={{ background: x.col }} />
        <span className="gc-t">{x.time}</span>
        {x.title}
      </div>
    );

  const listRow = (x: CalItem, key: number, locInline: boolean) => (
    <div key={key} className="gc-li" onClick={() => openItem(x)}>
      <i style={{ background: x.col }} />
      <span className="gc-lt">{x.allDay ? '종일' : x.time}</span>
      <span className="grow">
        {x.title}
        {x.loc && (locInline ? <span className="xs mut"> · {x.loc}</span> : <div className="xs mut">{x.loc}</div>)}
      </span>
    </div>
  );

  // ───────── 월 보기
  const month = () => {
    const ym = a.slice(0, 7),
      f = `${ym}-01`,
      s = addDays(f, -dow(f));
    const cur = sel || (td.slice(0, 7) === ym ? td : f);
    const days = Array.from({ length: 42 }, (_, i) => addDays(s, i));
    const rows = days[35].slice(0, 7) !== ym ? 5 : 6;
    const n = mob ? 3 : 4;
    const cell = (ds: string) => {
      if (mob && sel !== ds) {
        setSel(ds);
        return;
      }
      setSel(ds);
      setEdit({ ds });
    };
    return (
      <>
        <div className="card gc-card">
          <div className="gc-dow">
            {DOW.map((w, i) => (
              <div key={w} className={i === 0 ? 'sun' : i === 6 ? 'sat' : ''}>
                {w}
              </div>
            ))}
          </div>
          <div className="gc-grid" style={{ gridTemplateRows: `repeat(${rows},1fr)` }}>
            {days.slice(0, rows * 7).map((ds) => {
              const E = calEvents(ds);
              return (
                <div
                  key={ds}
                  className={`gc-cell${ds.slice(0, 7) !== ym ? ' out' : ''}${ds === cur ? ' sel' : ''}`}
                  onClick={() => cell(ds)}
                >
                  <div className={`gc-dn${ds === td ? ' today' : ''}${dow(ds) === 0 ? ' sun' : ''}`}>{Number(ds.slice(8))}</div>
                  {E.slice(0, n).map((x, i) =>
                    mob ? (
                      <div key={i} className="gc-bar" style={{ background: x.col }}>
                        {x.title}
                      </div>
                    ) : (
                      chip(x, i)
                    ),
                  )}
                  {E.length > n && (
                    <div
                      className="gc-more"
                      onClick={(e) => {
                        e.stopPropagation();
                        go(ds, 'day');
                      }}
                    >
                      {E.length - n}개 더보기
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {mob && (
          <div className="gc-daylist">
            <div className="gc-dlh">
              <b>{dLabel(cur)}</b>
              <button className="btn sm" onClick={() => setEdit({ ds: cur })}>
                + 일정
              </button>
            </div>
            {calEvents(cur).length ? (
              calEvents(cur).map((x, i) => listRow(x, i, false))
            ) : (
              <div className="empty">일정이 없어요 · 날짜를 한 번 더 누르면 바로 만들 수 있어요</div>
            )}
          </div>
        )}
      </>
    );
  };

  // ───────── 주 · 일 보기
  const week = (days: string[]) => {
    const now = new Date();
    const nowY = (Number(now.toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24) + now.getMinutes() / 60 - H0;
    const slot = (e: MouseEvent<HTMLDivElement>, ds: string) => {
      const r = e.currentTarget.getBoundingClientRect();
      const hh = Math.floor((e.clientY - r.top) / PX) + H0;
      setEdit({ ds, tm: `${String(Math.min(23, hh)).padStart(2, '0')}:00` });
    };
    return (
      <div className="card gc-card gc-wk" style={{ ['--cols' as string]: days.length }}>
        <div className="gc-wh">
          <div />
          {days.map((ds) => (
            <div key={ds} className={ds === td ? 'today' : ''} onClick={() => go(ds, 'day')}>
              <span>{DOW[dow(ds)]}</span>
              <b>{Number(ds.slice(8))}</b>
            </div>
          ))}
        </div>
        <div className="gc-wall">
          <div className="xs mut">종일</div>
          {days.map((ds) => (
            <div key={ds}>{calEvents(ds).filter((x) => x.allDay).map((x, i) => chip(x, i))}</div>
          ))}
        </div>
        <div className="gc-wb">
          <div className="gc-axis">
            {HOURS.map((hh) => (
              <div key={hh}>{hh < 12 ? `오전 ${hh}` : hh === 12 ? '오후 12' : `오후 ${hh - 12}`}시</div>
            ))}
          </div>
          {days.map((ds) => (
            <div key={ds} className="gc-col" onClick={(e) => slot(e, ds)}>
              {HOURS.map((hh) => (
                <div key={hh} className="gc-hr" />
              ))}
              {ds === td && nowY > 0 && <div className="gc-now" style={{ top: nowY * PX }} />}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ───────── 일정(목록) 보기
  const list = () => {
    const ym = a.slice(0, 7);
    const dim = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
    const out = [];
    for (let n = 1; n <= dim; n++) {
      const ds = `${ym}-${String(n).padStart(2, '0')}`;
      const E = calEvents(ds);
      if (!E.length) continue;
      out.push(
        <div key={ds} className={`gc-ld${ds === td ? ' today' : ''}`}>
          <div className="gc-ldd">
            <b>{n}</b>
            <span>
              {Number(ym.slice(5))}월, {DOW[dow(ds)]}
            </span>
          </div>
          <div className="grow">{E.map((x, i) => listRow(x, i, true))}</div>
        </div>,
      );
    }
    return <div className="card gc-card">{out.length ? out : <div className="empty">이 달에는 일정이 없어요</div>}</div>;
  };

  const body =
    mode === 'month'
      ? month()
      : mode === 'week'
        ? week(Array.from({ length: 7 }, (_, i) => addDays(addDays(a, -dow(a)), i)))
        : mode === 'day'
          ? week([a])
          : list();

  return (
    <>
      <style>{GC_CSS}</style>
      <div className="gc-head">
        <button className="gc-create" onClick={() => setEdit({ ds: mode === 'month' ? sel || td : a })}>
          <span className="gc-plus">+</span>만들기
        </button>
        <button
          className="btn sm"
          onClick={() => {
            setDay('');
            setSel('');
          }}
        >
          오늘
        </button>
        <button className="gc-nav" onClick={() => setDay(nav(-1))}>
          ‹
        </button>
        <button className="gc-nav" onClick={() => setDay(nav(1))}>
          ›
        </button>
        <b className="gc-title">{title}</b>
        <span className="grow" />
        <div className="seg">
          {MODES.map(([k, l]) => (
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {body}
      <div style={{ marginTop: 14 }}>
        <LawCard stores={stores} />
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        본사 구글 캘린더와 바로 연결돼요. 여기서 만들거나 고친 일정은 구글 캘린더에도 똑같이 바뀌어요. 노란색 · 보라색은 앱 일정(계약 만료 · 로열티
        납부일)이에요.{' '}
        <a className="blu" href="https://calendar.google.com" target="_blank" rel="noreferrer">
          구글 캘린더 열기 ↗
        </a>
      </div>

      {open != null && (
        <Modal onClose={() => setOpen(null)}>
          <div className="gc-pop">
            <div className="gc-ph">
              <i style={{ background: '#f6bf26' }} />
              <b>{open}</b>
            </div>
            <div className="xs mut" style={{ marginTop: 6 }}>
              앱에서 자동으로 보여주는 일정이에요 (계약서 · 매장 정보 · 로열티 설정에서 바뀌어요).
            </div>
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
              <button className="btn" onClick={() => setOpen(null)}>
                닫기
              </button>
            </div>
          </div>
        </Modal>
      )}
      {edit && <CalEdit init={edit} onClose={() => setEdit(null)} />}
    </>
  );
}

/** 만들기 (구글 캘린더 일정 편집처럼: 제목, 종일, 날짜 · 시간, 장소, 설명, 색상). 저장은 구글 연동 후 */
function CalEdit({ init, onClose }: { init: EditInit; onClose: () => void }) {
  const t0init =
    init.tm ??
    (() => {
      const h = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;
      return `${String(Math.min(22, h + 1)).padStart(2, '0')}:00`;
    })();
  const [title, setTitle] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [d0, setD0] = useState(init.ds);
  const [d1, setD1] = useState(init.ds);
  const [t0, setT0] = useState(t0init);
  const [t1, setT1] = useState(`${String(Math.min(23, Number(t0init.slice(0, 2)) + 1)).padStart(2, '0')}${t0init.slice(2)}`);
  const [loc, setLoc] = useState('');
  const [desc, setDesc] = useState('');
  const [col, setCol] = useState('7');
  return (
    <Modal onClose={onClose}>
      <div className="gc-edit">
        <input className="gc-tin" placeholder="제목 추가" value={title} autoFocus autoComplete="off" onChange={(e) => setTitle(e.target.value)} />
        <label className="row sm" style={{ margin: '12px 0 8px', gap: 6 }}>
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> 종일
        </label>
        <div className="gc-dt">
          <input
            type="date"
            value={d0}
            onChange={(e) => {
              setD0(e.target.value);
              if (d1 < e.target.value) setD1(e.target.value);
            }}
          />
          <input type="time" className="ge-time" value={t0} style={allDay ? { display: 'none' } : undefined} onChange={(e) => setT0(e.target.value)} />
          <span className="mut">–</span>
          <input type="date" value={d1} onChange={(e) => setD1(e.target.value)} />
          <input type="time" className="ge-time" value={t1} style={allDay ? { display: 'none' } : undefined} onChange={(e) => setT1(e.target.value)} />
        </div>
        <input placeholder="📍 위치 추가" value={loc} style={{ marginTop: 10 }} onChange={(e) => setLoc(e.target.value)} />
        <textarea rows={3} placeholder="📝 설명 추가" value={desc} style={{ marginTop: 8 }} onChange={(e) => setDesc(e.target.value)} />
        <div className="gc-cols">
          {['7', '1', '2', '3', '4', '5', '6', '8', '9', '10', '11'].map((k) => (
            <button key={k} title={GC_NAME[k]} className={col === k ? 'on' : ''} style={{ background: GC_COL[k] }} onClick={() => setCol(k)} />
          ))}
        </div>
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn pri" onClick={() => toast('준비 중이에요')}>
            저장
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** 법정 · 세무 일정 (앞으로 75일) + 계약 기간이 비어 있는 가맹점 */
function LawCard({ stores }: { stores: CalStore[] }) {
  const td = today();
  const E = lawEvents(td, addDays(td, 75), stores);
  const noEnd = stores.filter((s) => s.status !== 'CLOSED' && s.type === 'FRANCHISE' && !s.contractEnd);
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3>
        법정 · 세무 일정 <span className="r xs mut">앞으로 75일 · 캘린더에도 표시</span>
      </h3>
      {E.length ? (
        E.map((e, i) => {
          const d = dDiff(td, e.date);
          return (
            <div key={i} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)', gap: 8 }}>
              <span className={`tag ${d <= 7 ? 'red' : d <= 30 ? 'yel' : ''}`} style={{ minWidth: 52, textAlign: 'center' }}>
                {d === 0 ? '오늘' : `D-${d}`}
              </span>
              <span className="sm grow">{e.title}</span>
              <span className="xs mut">{dLabel(e.date)}</span>
            </div>
          );
        })
      ) : (
        <div className="empty">75일 안에 정해진 일정이 없어요</div>
      )}
      {noEnd.length > 0 && (
        <div className="note" style={{ marginTop: 10 }}>
          <b>계약 기간이 비어 있는 가맹점 {noEnd.length}곳</b> · 넣으면 갱신 통지 기간(만료 180~90일 전)을 자동으로 알려 드려요
          <div style={{ marginTop: 6 }}>
            {noEnd.map((s) => (
              <div key={s.id} className="row wrap" style={{ gap: 6, padding: '3px 0' }}>
                <span className="sm" style={{ width: 110 }}>
                  {s.name}
                </span>
                <input type="date" style={{ width: 150 }} defaultValue={s.contractStart ?? ''} onChange={() => toast('준비 중이에요')} title="계약 시작일" />
                <span className="xs mut">시작 → 만료</span>
                <input type="date" style={{ width: 150 }} defaultValue="" onChange={() => toast('준비 중이에요')} title="계약 만료일" />
              </div>
            ))}
            <div className="xs mut">시작일만 넣으면 계약서 기준 3년으로 만료일을 채워요</div>
          </div>
        </div>
      )}
      <div className="xs mut" style={{ marginTop: 8 }}>
        필수품목 공급가 인상 등 점주에게 불리한 거래조건 변경은 바꾸기 전에 전체 점주에게 통지 → 협의 → 결과 통지를 해야 해요. 점주 소통 › 필수품목 협의에서
        기록까지 남길 수 있어요. 세무 일정은 법인 기준 일반 일정이라 세무사 일정과 맞춰 주세요.
      </div>
    </div>
  );
}
