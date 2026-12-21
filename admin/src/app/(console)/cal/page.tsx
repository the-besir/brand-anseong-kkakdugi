'use client';

import { PHASE2 } from '@/lib/phase';

import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Modal, SkCal, SkList, toast, ChipBar } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { GoogleCard } from './google-card';
import { useSkin } from '@/design/skin';
import { CalN } from './v2/cal-n';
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
  type CalEv,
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

type EditInit = { ds: string; tm?: string; ev?: CalEv };
const hm = (s: string) => s.slice(11, 16);
const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** 2차(skin=n)는 v2 폴더, 그 밖에는 옛 화면 그대로 */
export default function CalPage() {
  const skin = useSkin();
  return skin === 'n' ? <CalN /> : <CalLegacy />;
}

/** 캘린더: 기존 본사앱 viewCal (월 · 주 · 일 · 일정 보기 + 법정 · 세무 일정 카드) */
function CalLegacy() {
  const [stores, setStores] = useState<CalStore[]>([]);
  const [dueDay, setDueDay] = useState(10);
  const [mode, setMode] = useState<Mode>('month');
  const [day, setDay] = useState(''); // 보고 있는 기준 날짜 (비면 오늘)
  const [sel, setSel] = useState(''); // 월 보기에서 고른 날짜
  const [open, setOpen] = useState<string | null>(null); // 앱 일정 보기
  const [edit, setEdit] = useState<EditInit | null>(null);
  const mob = useMobile();
  const [evs, setEvs] = useState<CalEv[]>([]);
  const [gInfo, setGInfo] = useState<{ google: boolean; warning: string | null } | null>(null);
  const [rev, setRev] = useState(0);
  // 첫 불러오기가 끝났는지 (실패해도 끝): 그 전에는 달력 · 법정 일정 자리에 뼈대
  const [evReady, setEvReady] = useState(false);
  const [stReady, setStReady] = useState(false);

  useEffect(() => {
    api<CalStore[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message))
      .finally(() => setStReady(true));
    // 로열티 납부일은 정산 설정에서 (정산 권한이 없으면 기본 10일)
    if (PHASE2)
      api<{ royaltyDueDay?: number }>('billing/settings')
        .then((s) => s?.royaltyDueDay && setDueDay(s.royaltyDueDay))
        .catch(() => {});
  }, []);

  const td = today();
  const a = day || td;

  // 보고 있는 달(앞뒤 2주 포함) 본사 일정
  const vym = a.slice(0, 7);
  useEffect(() => {
    const from = addDays(`${vym}-01`, -14);
    const to = addDays(`${addYm(vym, 1)}-01`, 14);
    api<{ google: boolean; warning: string | null; events: CalEv[] }>(`calendar/events?from=${from}&to=${to}`)
      .then((r) => {
        setEvs(r.events);
        setGInfo({ google: r.google, warning: r.warning });
      })
      .catch((e: Error) => toast(e.message))
      .finally(() => setEvReady(true));
  }, [vym, rev]);
  const reload = () => setRev((n) => n + 1);

  // 달마다 앱 일정을 한 번만 만든다
  const evCache = useMemo(() => new Map<string, ReturnType<typeof appEvents>>(), [stores, dueDay]);
  const calEvents = (ds: string): CalItem[] => {
    const ym = ds.slice(0, 7);
    if (!evCache.has(ym)) evCache.set(ym, appEvents(ym, stores, PHASE2 ? dueDay : null));
    const app: CalItem[] = evCache
      .get(ym)!
      .filter((x) => x.date === ds)
      .map((x) => ({ app: 1 as const, title: x.title, allDay: true, sort: '00', col: x.c === 'yel' ? '#f6bf26' : '#8e24aa' }));
    const mine: CalItem[] = evs
      .filter((e) => e.start.slice(0, 10) <= ds && e.end.slice(0, 10) >= ds)
      // 자정에 끝나는 시간 일정은 다음 날에 그리지 않는다
      .filter((e) => e.allDay || e.start.slice(0, 10) === ds || hm(e.end) !== '00:00' || e.end.slice(0, 10) !== ds)
      .map((e) => {
        const first = e.start.slice(0, 10) === ds;
        return {
          ev: e,
          title: e.title,
          allDay: e.allDay || !first,
          time: e.allDay ? undefined : first ? hm(e.start) : undefined,
          sort: e.allDay || !first ? '01' : hm(e.start),
          col: GC_COL[e.color ?? ''] ?? GC_COL[''],
          loc: e.location ?? undefined,
        };
      });
    return [...app, ...mine].sort((x, y) => (x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0));
  };

  const go = (ds: string, m?: Mode) => {
    setDay(ds);
    if (m) setMode(m);
  };
  const openItem = (x: CalItem) => {
    if (x.app) setOpen(x.title);
    else if (x.ev) setEdit({ ds: x.ev.start.slice(0, 10), ev: x.ev });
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
              {calEvents(ds)
                .filter((x) => !x.allDay && x.ev)
                .map((x, i) => {
                  const e = x.ev!;
                  const s0 = Math.max(H0 * 60, toMin(hm(e.start)));
                  const e0 = e.end.slice(0, 10) > ds ? H1 * 60 : Math.max(s0 + 20, toMin(hm(e.end)));
                  return (
                    <div
                      key={i}
                      className="gc-blk"
                      style={{ top: ((s0 - H0 * 60) / 60) * PX, height: Math.max(18, ((e0 - s0) / 60) * PX - 2), background: x.col }}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        openItem(x);
                      }}
                    >
                      <b>{e.title}</b>
                      <span>
                        {hm(e.start)} – {e.end.slice(0, 10) > ds ? '' : hm(e.end)}
                      </span>
                    </div>
                  );
                })}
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
        <ChipBar label="보기" items={MODES} value={mode} onChange={setMode} />
      </div>
      {evReady && stReady ? body : <SkCal />}
      <div style={{ marginTop: 14 }}>
        {stReady ? (
          <LawCard
            stores={stores}
            onStore={(s) => setStores((L) => L.map((x) => (x.id === s.id ? { ...x, contractStart: s.contractStart, contractEnd: s.contractEnd } : x)))}
          />
        ) : (
          <SkList rows={4} avatar={false} />
        )}
      </div>
      {gInfo?.warning && <div className="note yel">구글 캘린더를 읽지 못해 저장해 둔 일정만 보여요 · {gInfo.warning}</div>}
      <GoogleCard onChange={reload} />
      <div className="xs mut" style={{ marginTop: 8 }}>
        {gInfo?.google
          ? '본사 구글 캘린더와 바로 연결돼요. 여기서 만들거나 고친 일정은 구글 캘린더에도 똑같이 바뀌어요.'
          : '구글 캘린더 연동 전이라 일정은 본사 콘솔에만 저장돼요. 위에서 구글 계정을 연결하면 본사 구글 캘린더와 맞춰져요.'}{' '}
        노란색 · 보라색은 앱 일정(계약 만료 · 로열티 납부일)이에요.{' '}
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
      {edit && (
        <CalEdit
          init={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            reload();
          }}
        />
      )}
    </>
  );
}

/** 만들기 · 고치기 (구글 캘린더 일정 편집처럼: 제목, 종일, 날짜 · 시간, 장소, 설명, 색상) */
function CalEdit({ init, onClose, onSaved }: { init: EditInit; onClose: () => void; onSaved: () => void }) {
  const ev = init.ev;
  const t0init =
    init.tm ??
    (() => {
      const h = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false })) % 24;
      return `${String(Math.min(22, h + 1)).padStart(2, '0')}:00`;
    })();
  const [title, setTitle] = useState(ev?.title ?? '');
  const [allDay, setAllDay] = useState(ev?.allDay ?? false);
  const [d0, setD0] = useState(ev ? ev.start.slice(0, 10) : init.ds);
  const [d1, setD1] = useState(ev ? ev.end.slice(0, 10) : init.ds);
  const [t0, setT0] = useState(ev && !ev.allDay ? hm(ev.start) : t0init);
  const [t1, setT1] = useState(
    ev && !ev.allDay ? hm(ev.end) : `${String(Math.min(23, Number(t0init.slice(0, 2)) + 1)).padStart(2, '0')}${t0init.slice(2)}`,
  );
  const [loc, setLoc] = useState(ev?.location ?? '');
  const [desc, setDesc] = useState(ev?.description ?? '');
  const [col, setCol] = useState(ev?.color ?? '7');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!title.trim()) return toast('제목을 넣어 주세요');
    const start = allDay ? d0 : `${d0}T${t0}`;
    const end = allDay ? d1 : `${d1}T${t1}`;
    if (end < start) return toast('끝나는 시간이 시작보다 빨라요');
    setBusy(true);
    try {
      const body = { title: title.trim(), allDay, start, end, location: loc, description: desc, color: col };
      const r = await api<CalEv>(ev ? `calendar/events/${ev.id}` : 'calendar/events', { method: ev ? 'PATCH' : 'POST', body });
      toast(r.syncError ? `저장했지만 구글 캘린더에는 못 넣었어요 · ${r.syncError}` : ev ? '일정을 고쳤어요' : '일정을 만들었어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!ev || !confirm(`'${ev.title}' 일정을 지울까요?`)) return;
    try {
      await api(`calendar/events/${ev.id}`, { method: 'DELETE' });
      toast('일정을 지웠어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };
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
        {ev?.syncError && <div className="note yel xs">구글 캘린더에 반영하지 못했어요 · {ev.syncError}</div>}
        <div className="row" style={{ justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
          {ev && (
            <button className="btn dan" onClick={del}>
              삭제
            </button>
          )}
          <span className="grow" />
          <button className="btn" onClick={onClose}>
            취소
          </button>
          <button className="btn pri" disabled={busy} onClick={save}>
            저장
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** 법정 · 세무 일정 (앞으로 75일) + 계약 기간이 비어 있는 가맹점 */
function LawCard({ stores, onStore }: { stores: CalStore[]; onStore: (s: CalStore) => void }) {
  const td = today();
  const [ds, setDs] = useState<Record<string, { s?: string; e?: string }>>({});
  const saveDates = async (s: CalStore, start: string, end: string) => {
    // 시작일만 넣으면 계약서 기준 3년으로 만료일을 채운다 (시작일 + 3년 − 1일)
    const e = end || (start ? addDays(`${Number(start.slice(0, 4)) + 3}${start.slice(4)}`, -1) : '');
    if (!e) return;
    if (start && e < start) return toast('만료일이 시작일보다 빨라요');
    try {
      await api(`stores/${s.id}`, { method: 'PATCH', body: { contractStart: start || null, contractEnd: e } });
      onStore({ ...s, contractStart: start || null, contractEnd: e });
      toast(`${s.name} 계약 기간을 넣었어요 (만료 ${e})`);
    } catch (err) {
      toast((err as Error).message);
    }
  };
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
                <input
                  type="date"
                  style={{ width: 150 }}
                  value={ds[s.id]?.s ?? s.contractStart ?? ''}
                  onChange={(e) => setDs((d) => ({ ...d, [s.id]: { ...d[s.id], s: e.target.value } }))}
                  title="계약 시작일"
                />
                <span className="xs mut">시작 → 만료</span>
                <input
                  type="date"
                  style={{ width: 150 }}
                  value={ds[s.id]?.e ?? ''}
                  onChange={(e) => setDs((d) => ({ ...d, [s.id]: { ...d[s.id], e: e.target.value } }))}
                  title="계약 만료일"
                />
                <button
                  className="btn sm"
                  disabled={!(ds[s.id]?.s ?? s.contractStart) && !ds[s.id]?.e}
                  onClick={() => saveDates(s, ds[s.id]?.s ?? s.contractStart ?? '', ds[s.id]?.e ?? '')}
                >
                  저장
                </button>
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
