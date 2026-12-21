'use client';

import './cal-n.css';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { TbStepper, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { PHASE2 } from '@/lib/phase';
import { useOption } from '@/design/options';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import type { CalEv, CalStore } from '../cal-utils';
import {
  CATS,
  MODES,
  addDays,
  addYm,
  appItems,
  deadlines,
  hqItems,
  isMode,
  mdw,
  today,
  weekOf,
  type Cat,
  type Item,
  type Mode,
} from './cal-model';
import { DueMini, IcOut, IcPlus } from './cal-ui';
import { MonthA, MonthB, MonthC, type MonthProps } from './cal-month';
import { DayView, TimeGrid, WeekCols } from './cal-week';
import { ListView } from './cal-list';
import { EditDlg, ItemPop, type EditInit } from './cal-pop';
import { DuePanel, GooglePanel } from './cal-side';

/* =====================================================================
 * 캘린더 2차 (skin=n). "이번 달에 무슨 일이 있고, 놓치면 안 되는 마감이 언제인가"를 먼저.
 *   조절 줄: 오늘 · ‹ 기간 › · 범주(범례 겸 거르기) · 월/주/일/일정 (주소 ?tab=)
 *   달력이 주인공 → 아래에 다가오는 마감 · 가맹계약 만료 · 구글 캘린더 연결
 * 데이터 · 저장은 옛 화면과 같은 API (stores · billing/settings · calendar/events · calendar/status)
 * ===================================================================== */

export function CalN() {
  const [stores, setStores] = useState<CalStore[]>([]);
  const [dueDay, setDueDay] = useState(10);
  const [day, setDay] = useState(''); // 보고 있는 기준 날짜 (비면 오늘)
  const [sel, setSel] = useState(''); // 월 보기에서 고른 날
  const [evs, setEvs] = useState<CalEv[]>([]);
  const [gInfo, setGInfo] = useState<{ google: boolean; warning: string | null } | null>(null);
  const [rev, setRev] = useState(0);
  const [evReady, setEvReady] = useState(false);
  const [stReady, setStReady] = useState(false);
  const [evErr, setEvErr] = useState<string | null>(null);
  const [hide, setHide] = useState<Cat[]>([]);
  const [pop, setPop] = useState<{ it: Item; at: DOMRect } | null>(null);
  const [edit, setEdit] = useState<EditInit | null>(null);
  const vMonth = useOption('cal_month');
  const vWeek = useOption('cal_week');
  const vFace = useOption('cal_face');

  // 보기 = 주소 ?tab= (링크로 연 보기가 그대로 열린다). 없으면 기본 '월'을 적어 둔다
  const tabQ = useUrlParam('tab');
  const mode: Mode = isMode(tabQ) ? tabQ : 'month';
  useEffect(() => {
    if (!isMode(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'month');
  }, []);
  const setMode = (m: Mode) => {
    setPop(null);
    setUrlParam('tab', m);
  };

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
  const vym = a.slice(0, 7);
  // 보고 있는 달(앞뒤 2주 포함) 본사 일정
  useEffect(() => {
    const from = addDays(`${vym}-01`, -14);
    const to = addDays(`${addYm(vym, 1)}-01`, 14);
    let live = true;
    api<{ google: boolean; warning: string | null; events: CalEv[] }>(`calendar/events?from=${from}&to=${to}`)
      .then((r) => {
        if (!live) return;
        setEvs(r.events);
        setGInfo({ google: r.google, warning: r.warning });
        setEvErr(null);
      })
      .catch((e: Error) => {
        if (!live) return;
        toast(e.message);
        // 지난번에 불러온 다른 달 일정이 남아 보이지 않게 비운다 (앱이 넣는 마감만 남는다)
        setEvs([]);
        setEvErr(e.message);
      })
      .finally(() => live && setEvReady(true));
    return () => {
      live = false;
    };
  }, [vym, rev]);
  const reload = useCallback(() => setRev((n) => n + 1), []);

  const due = PHASE2 ? dueDay : null;
  const all = useMemo(() => {
    const from = addDays(`${vym}-01`, -14);
    const to = addDays(`${addYm(vym, 1)}-01`, 14);
    return [...appItems(from, to, stores, due), ...hqItems(evs)];
  }, [vym, stores, due, evs]);
  const items = useMemo(() => all.filter((x) => !hide.includes(x.cat)), [all, hide]);
  const dues = useMemo(() => deadlines(stores, due), [stores, due]);
  // 계약 기간이 이미 지난 가맹점: 옆 목록 맨 위에 '기간 지남'으로 (달력 아래 가맹계약 만료와 같은 기준)
  const td0 = today();
  const lapsed = useMemo(
    () => stores.filter((s) => s.status !== 'CLOSED' && s.type === 'FRANCHISE' && s.contractEnd && s.contractEnd < td0),
    [stores, td0],
  );

  // 지금 보이는 기간 (범주 단추의 개수)
  const week = weekOf(a);
  const [p0, p1] =
    mode === 'week' ? [week[0], week[6]] : mode === 'day' ? [a, a] : [`${vym}-01`, addDays(`${addYm(vym, 1)}-01`, -1)];
  const count = (c: Cat) => all.filter((x) => x.cat === c && x.d0 <= p1 && x.d1 >= p0).length;

  // ───────── 머리줄
  const yy = Number(a.slice(0, 4));
  const mm = Number(a.slice(5, 7));
  const title =
    mode === 'week'
      ? `${Number(week[0].slice(5, 7))}월 ${Number(week[0].slice(8))}일 – ${week[6].slice(5, 7) !== week[0].slice(5, 7) ? `${Number(week[6].slice(5, 7))}월 ` : ''}${Number(week[6].slice(8))}일`
      : mode === 'day'
        ? mdw(a)
        : `${yy}년 ${mm}월`;
  const unit = mode === 'week' ? '주' : mode === 'day' ? '날' : '달';
  const nav = (dir: number) => {
    setPop(null);
    setSel('');
    setDay(mode === 'month' || mode === 'list' ? `${addYm(vym, dir)}-01` : addDays(a, dir * (mode === 'week' ? 7 : 1)));
  };
  const isNow = mode === 'week' ? week.includes(td) : mode === 'day' ? a === td : vym === td.slice(0, 7);

  const openItem = useCallback((it: Item, el: HTMLElement) => setPop({ it, at: el.getBoundingClientRect() }), []);
  const closePop = useCallback(() => setPop(null), []);
  const create = (ds: string, tm?: string) => {
    setPop(null);
    setEdit({ ds, tm });
  };
  const goDay = (ds: string) => {
    setDay(ds);
    setSel(ds);
    setMode('day');
  };
  // 마감 줄을 누르면 월 보기에서 그 날을 고른다
  const goDue = (ds: string) => {
    setDay(ds);
    setSel(ds);
    setMode('month');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const allDue = () => document.getElementById('tb-cal-due')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const toLapsed = () => document.getElementById('tb-cal-cb')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const remove = async (ev: CalEv) => {
    if (!confirm(`'${ev.title}' 일정을 지울까요?`)) return;
    try {
      await api(`calendar/events/${ev.id}`, { method: 'DELETE' });
      toast('일정을 지웠어요');
      setPop(null);
      reload();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts): 구글 캘린더 열기 · 일정 만들기
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);
  const newDay = mode === 'month' ? sel || (vym === td.slice(0, 7) ? td : `${vym}-01`) : a;

  const ready = evReady && stReady;
  const mp: MonthProps = {
    ym: vym,
    td,
    items,
    dues,
    sel,
    onSel: setSel,
    onItem: openItem,
    onCreate: create,
    onDay: goDay,
    onGoDue: goDue,
    onAllDue: allDue,
    hid: hide.length > 0,
    lapsed,
    onLapsed: toLapsed,
  };
  const wp = { td, items, onItem: openItem, onCreate: create, onDay: goDay, hid: hide.length > 0 };
  const body = !ready ? (
    <CalSk mode={mode} v={mode === 'month' ? vMonth : vWeek} />
  ) : mode === 'month' ? (
    vMonth === 'b' ? (
      <MonthB {...mp} />
    ) : vMonth === 'c' ? (
      <MonthC {...mp} />
    ) : (
      <MonthA {...mp} />
    )
  ) : mode === 'week' ? (
    vWeek === 'b' ? (
      <WeekCols days={week} {...wp} />
    ) : (
      <TimeGrid days={week} {...wp} />
    )
  ) : mode === 'day' ? (
    <DayView v={vWeek} ds={a} {...wp} extra={<DueMini L={dues} max={3} onGo={goDue} onAll={allDue} lapsed={lapsed} onLapsed={toLapsed} />} />
  ) : (
    <ListView ym={vym} {...wp} />
  );

  return (
    <div className="tb-stack tb-cal-n" data-face={vFace}>
      {acts
        ? createPortal(
            <>
              <a className="tb-btn tb-cal-gl" href="https://calendar.google.com" target="_blank" rel="noreferrer">
                <IcOut />
                구글 캘린더 열기
              </a>
              <button type="button" className="tb-btn tb-btn-pri" onClick={() => create(newDay)}>
                <IcPlus light />
                일정 만들기
              </button>
            </>,
            acts,
          )
        : null}

      <div className="tb-ctl tb-cal-ctl">
        <button
          type="button"
          className="tb-btn"
          disabled={isNow && !sel}
          onClick={() => {
            setPop(null);
            setDay('');
            setSel('');
          }}
        >
          오늘
        </button>
        <TbStepper prev={`이전 ${unit}`} next={`다음 ${unit}`} onPrev={() => nav(-1)} onNext={() => nav(1)}>
          {title}
        </TbStepper>
        <div className="tb-cal-cats" role="group" aria-label="보이는 범주">
          {CATS.map(([k, l]) => {
            const on = !hide.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                className={`is-${k}`}
                title={on ? `${l} 숨기기` : `${l} 보이기`}
                onClick={() => setHide((h) => (on ? [...h, k] : h.filter((x) => x !== k)))}
              >
                <i className={k === 'hq' ? 'tb-cal-dot is-key' : `tb-cal-dia is-${k}`} aria-hidden="true" />
                {l}
                <span className="n">{ready ? count(k) : ''}</span>
              </button>
            );
          })}
        </div>
        <span className="tb-grow" />
        <div className="tb-seg tb-cal-modes" role="group" aria-label="보기">
          {MODES.map(([k, l]) => (
            <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>

      {evErr && ready ? (
        <p className="tb-cal-err" role="alert">
          본사 일정을 불러오지 못해 앱이 넣는 마감만 보여요 · {evErr}
          <button type="button" className="tb-btn tb-btn-text" onClick={reload}>
            다시 불러오기
          </button>
        </p>
      ) : null}

      {body}

      <DuePanel
        L={dues}
        stores={stores}
        ready={stReady}
        onGo={goDue}
        onStore={(s) => setStores((L) => L.map((x) => (x.id === s.id ? { ...x, contractStart: s.contractStart, contractEnd: s.contractEnd } : x)))}
      />
      <GooglePanel onChange={reload} warning={gInfo?.warning} />
      <p className="tb-foot">
        {gInfo?.google
          ? '본사 구글 캘린더와 바로 연결돼요. 여기서 만들거나 고친 일정은 구글 캘린더에도 똑같이 바뀌어요.'
          : '구글 캘린더 연동 전이라 일정은 본사 콘솔에만 저장돼요. 위에서 구글 계정을 연결하면 본사 구글 캘린더와 맞춰져요.'}{' '}
        마름모는 앱이 계약서 · 매장 정보 · 정산 설정에서 자동으로 넣는 마감이에요 (주황 계약 · 법정, 파랑 세무 · 로열티).
      </p>

      {pop ? (
        <ItemPop
          it={pop.it}
          at={pop.at}
          onClose={closePop}
          onEdit={(ev) => {
            setPop(null);
            setEdit({ ds: ev.start.slice(0, 10), ev });
          }}
          onDelete={(ev) => void remove(ev)}
        />
      ) : null}
      {edit ? (
        <EditDlg
          init={edit}
          google={!!gInfo?.google}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}

/* ---------- 불러오는 중: 보기 모양 그대로의 빈 칸 ---------- */
function CalSk({ mode, v }: { mode: Mode; v: string }) {
  const rows = mode === 'month' ? 5 : mode === 'list' ? 6 : 1;
  return (
    <div className={`tb-cal-sk is-${mode} ${mode === 'month' ? `is-v${v}` : ''}`} role="status" aria-label="일정을 불러오는 중">
      <div className="tb-cal-sk-g">
        {mode === 'month' || mode === 'week'
          ? Array.from({ length: (mode === 'month' ? rows : 1) * 7 }, (_, i) => (
              <span key={i}>
                <i />
                {i % 3 === 0 ? <b /> : null}
                {i % 4 === 1 ? <b /> : null}
              </span>
            ))
          : Array.from({ length: rows }, (_, i) => (
              <span key={i} className="r">
                <i />
                <b />
              </span>
            ))}
      </div>
      {mode === 'month' && v !== 'b' ? (
        <div className="tb-cal-sk-s">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      ) : null}
    </div>
  );
}
