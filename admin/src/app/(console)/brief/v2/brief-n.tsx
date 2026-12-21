'use client';

import './brief-n.css';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon, Sk, SkLines, SkWrap, TbDelta, TbPanel, TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { PHASE2 } from '@/lib/phase';
import { addDays, addYm, man, sum, today, ymNow } from '../../_dash/kk';
import { okOrder, useKkData, type KkData } from '../../_dash/data';
import { alertsList } from '../../_dash/dashboard';
import { speakText, speakingTitle, speechLines, stopSpeak, useVoice } from '../../_dash/voice';
import { buildDayBriefing, buildMonthBriefing, buildPrevMonthBriefing, type CalData, type NewsData } from '../build';
import {
  atLabel,
  calRows,
  careStores,
  dayBars,
  headModel,
  isTab,
  LISTEN,
  mixParts,
  monthBars,
  newsGroups,
  orderBoard,
  parseSecs,
  secOf,
  storeRank,
  TABS,
  TITLE,
  tidy,
  todayLine,
  wonM,
  wonS,
  wonW,
  type Head,
  type Sec,
  type Tab,
} from './brief-model';

/* =====================================================================
 * 오늘의 브리핑 2차 (skin=n). 글이 주인공인 화면: 신문 1면처럼 "결론 한 줄 → 요약 → 기사" 순서로 읽힌다.
 *   ① 윗부분 (brief_top): A 머리기사 · B 큰 숫자 · C 듣기 먼저. 어느 시안이든 듣기 버튼과 AI 요약이 여기 있다
 *   ② 기사 (brief_body): A 신문 단 · B 한 줄 읽기. 브리핑 글을 머리말(매출 · 리뷰 …)마다 기사로 나누고
 *      기사마다 숫자 하나 · 문장 · 작은 그림 · 갈 곳을 붙인다. 듣는 동안 읽는 기사에 옅은 바탕
 *   ③ 오늘 챙길 일 ④ 맨 아래 기준 시각 · 출처
 * 글은 옛 화면과 같은 build.ts 로 만든다 (듣기 · AI 요약이 같은 글을 쓴다). 탭은 주소 ?tab=d|p|m.
 * ===================================================================== */

interface AiNote {
  title: string | null;
  body: string;
  by: string | null;
  createdAt: string;
}
interface Play {
  tab: Tab;
  title: string;
  txt: string;
  mins: number;
  /** 브리핑 전체를 읽는 중 */
  playing: boolean;
  /** 목소리를 받는 중 */
  loading: boolean;
  /** 지금 읽는 기사 머리말 (이 화면에서 읽는 중일 때만) */
  onK: string | null;
  say: (s: Sec) => void;
}
interface Ctx {
  k: KkData;
  tab: Tab;
  H: Head;
  cal: CalData | null;
}

/* ---------- 화면 ---------- */
export function BriefN() {
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw) ? raw : 'd';
  const top = useOption('brief_top');
  const body = useOption('brief_body');
  const play = useOption('brief_play');
  const { me } = useMe();
  // 브리핑 문장은 인사이트(리뷰 · SNS · 실시간)까지 모아 한 번에 만든다 (옛 화면과 같음)
  const k = useKkData({ waitIns: true });
  const ceo = me?.user.name ?? '대표';
  useVoice();

  // 뉴스 · 매장 근처 축제 (서버가 담아 둔다). 못 받아도 브리핑은 그대로
  const [news, setNews] = useState<NewsData | null>(null);
  useEffect(() => {
    api<NewsData>('news')
      .then(setNews)
      .catch(() => setNews(null));
  }, []);
  // 일정: 오늘 ~ 6일 뒤 (캘린더 권한이 없거나 못 받으면 일정 기사만 빠진다)
  const [cal, setCal] = useState<CalData | null>(null);
  useEffect(() => {
    const td0 = today();
    api<CalData>(`calendar/events?from=${td0}&to=${addDays(td0, 6)}`)
      .then(setCal)
      .catch(() => setCal(null));
  }, []);

  const texts = useMemo(() => {
    if (k.loading || k.error) return null;
    return { d: buildDayBriefing(k, ceo, news, cal), m: buildMonthBriefing(k), p: buildPrevMonthBriefing(k) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k.at, k.loading, k.error, ceo, news, cal]);

  const tabs = <TbTabs label="브리핑 기간" items={TABS} value={tab} onChange={(t) => setUrlParam('tab', t)} />;
  const acts = (
    <TopActs
      onReload={() => {
        k.reload();
        toast('새로 만드는 중…');
      }}
    />
  );

  if (!texts)
    return (
      <>
        {acts}
        {tabs}
        <div className="tb-stack tb-brief-x">
          <Making tab={tab} err={k.error} onRetry={k.reload} />
        </div>
      </>
    );

  const txt = texts[tab];
  const title = TITLE[tab];
  const H = headModel(k, tab, ceo);
  const topics = news ? [...new Set(news.news.items.map((i) => i.topic))] : [];
  const secs = parseSecs(txt, topics);
  const at = atLabel(k.at).slice(6);

  // 읽어주기: 이 화면 제목으로 읽는 중이면 지금 읽는 기사를 찾는다
  const playT = speakingTitle();
  const mine = playT === title || playT.startsWith(`${title} · `);
  const SL = speechLines();
  const onI = mine && SL.idx >= 0 ? secOf(secs, SL.parts[SL.idx] ?? '') : -1;
  const P: Play = {
    tab,
    title,
    txt,
    mins: Math.max(1, Math.round(String(txt || '').length / 330)),
    playing: playT === title,
    loading: mine && SL.loading,
    onK: onI >= 0 ? secs[onI].k : null,
    say: (s) => (playT === `${title} · ${s.k}` ? stopSpeak() : void speakText(s.speak, `${title} · ${s.k}`)),
  };
  const C: Ctx = { k, tab, H, cal };
  const noteKind = tab === 'd' ? 'brief.day' : 'brief.month';
  const noteDate = tab === 'd' ? today() : `${tab === 'p' ? addYm(ymNow(), -1) : ymNow()}-01`;
  const ai = { kind: noteKind, date: noteDate, text: `${title}\n${txt}`, auto: tab === 'd' };

  return (
    <>
      {acts}
      {tabs}
      <div className={`tb-stack tb-brief-x is-top-${top} is-body-${body}`} data-play={play}>
        {top === 'b' ? (
          <FrontB H={H} P={P} ai={ai} />
        ) : top === 'c' ? (
          <FrontC H={H} P={P} ai={ai} secs={secs} at={at} />
        ) : (
          <FrontA H={H} P={P} ai={ai} at={at} />
        )}
        {body === 'b' ? <BodyRead secs={secs} C={C} P={P} news={tab === 'd' ? news : null} /> : <BodyPaper secs={secs} C={C} P={P} news={tab === 'd' ? news : null} />}
        <TodoPanel k={k} />
        <p className="tb-foot">
          {atLabel(k.at)} 기준 · 시트 매출 · POS · 리뷰 · 발주 · {PHASE2 ? '계약 · ' : ''}뉴스. 글은 들을 때와 같고, 매장 여러 곳을 늘어놓은 곳은 줄여서 보여 줘요 (전체는 그림에).
        </p>
      </div>
    </>
  );
}

/* ---------- 제목 줄 오른쪽 ---------- */
function TopActs({ onReload }: { onReload: () => void }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById('top-acts')), []);
  if (!el) return null;
  return createPortal(
    <button type="button" className="tb-btn" onClick={onReload} title="매출 · 리뷰 · 발주를 다시 받아 브리핑을 새로 만들어요">
      <Icon name="refresh" size={16} />
      새로고침
    </button>,
    el,
  );
}

/* ---------- 불러오는 중 · 오류 ---------- */
function Making({ tab, err, onRetry }: { tab: Tab; err: string; onRetry: () => void }) {
  const name = tab === 'd' ? '오늘 브리핑' : TITLE[tab];
  return (
    <>
      <TbPanel className="tb-brief-a">
        <p className="tb-brief-dl">{todayLine()}</p>
        <h2 className="tb-brief-hl">{err ? `${name}을 만들지 못했어요` : `${name}을 만드는 중이에요`}</h2>
        <p className="tb-brief-sub">{err || (PHASE2 ? '매출 · 리뷰 · 발주 · 계약 · 뉴스를 모으고 있어요' : '매출 · 리뷰 · 발주 · 뉴스를 모으고 있어요')}</p>
        {err ? (
          <p className="tb-brief-retry">
            <button type="button" className="tb-btn" onClick={onRetry}>
              <Icon name="refresh" size={16} />
              다시 불러오기
            </button>
          </p>
        ) : (
          <SkWrap label="브리핑을 만드는 중" className="tb-brief-sk">
            <SkLines n={3} />
          </SkWrap>
        )}
      </TbPanel>
      {err ? null : (
        <SkWrap label="기사를 불러오는 중" className="tb-brief-sk2">
          <TbPanel>
            <div className="tb-brief-skg">
              {[0, 1, 2].map((i) => (
                <div key={i}>
                  <Sk w={64} h={14} />
                  <Sk w={140} h={24} style={{ marginTop: 12 }} />
                  <SkLines n={4} />
                </div>
              ))}
            </div>
          </TbPanel>
        </SkWrap>
      )}
    </>
  );
}

/* =====================================================================
 * 듣기
 * ===================================================================== */
const PlayI = ({ s = 16 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
  </svg>
);
const StopI = ({ s = 16 }: { s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <rect x="6" y="6" width="12" height="12" rx="2" />
  </svg>
);

/** 브리핑 전체 듣기 버튼 (누르면 읽고, 다시 누르면 멈춘다. 읽는 동안 오른쪽 아래 읽어주기 창이 뜬다) */
function Listen({ P, big }: { P: Play; big?: boolean }) {
  const on = P.playing;
  return (
    <button
      type="button"
      className={`tb-brief-play ${big ? 'is-big' : ''} ${on ? 'is-on' : ''}`}
      aria-pressed={on}
      onClick={() => (on ? stopSpeak() : void speakText(P.txt, P.title))}
    >
      <span className="i">{on ? <StopI s={big ? 20 : 14} /> : <PlayI s={big ? 24 : 16} />}</span>
      <span className="x">
        <b>{on ? (P.loading ? '목소리 준비 중' : '읽는 중') : LISTEN[P.tab]}</b>
        <small>{on ? (P.onK ? `지금 ${P.onK} · 누르면 멈춰요` : '누르면 멈춰요') : `약 ${P.mins}분 · 밝은 여성 목소리`}</small>
      </span>
    </button>
  );
}
/** 기사 하나만 듣기 */
function Say({ s, P }: { s: Sec; P: Play }) {
  const on = speakingTitle() === `${P.title} · ${s.k}`;
  return (
    <button type="button" className={`tb-brief-say ${on ? 'is-on' : ''}`} onClick={() => P.say(s)} aria-label={on ? `${s.k} 멈추기` : `${s.k}만 듣기`} title={on ? '멈추기' : '이 부분만 듣기'}>
      {on ? <StopI s={12} /> : <Icon name="spk" size={16} />}
    </button>
  );
}

/* =====================================================================
 * AI 요약 (옛 AiNoteCard 와 같은 API: ai/notes/latest · ai/notes/brief)
 * 오늘 탭은 그날 요약이 없으면 처음 열 때 한 번 자동으로 만든다. 이번 달 · 저번 달은 버튼으로
 * ===================================================================== */
const autoTried = new Set<string>();
type AiArg = { kind: string; date: string; text: string; auto: boolean };

function useAiNote({ kind, date, text, auto }: AiArg) {
  const [note, setNote] = useState<AiNote | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const make = useCallback(async () => {
    setBusy(true);
    try {
      setNote(await api<AiNote>('ai/notes/brief', { body: { kind, date, text: text.slice(0, 12000) } }));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [kind, date, text]);
  useEffect(() => {
    let live = true;
    setNote(undefined);
    api<AiNote | null>(`ai/notes/latest?kind=${kind}&date=${date}`)
      .then((r) => {
        if (!live) return;
        const n = r ?? null;
        setNote(n);
        const key = `${kind}:${date}`;
        if (!n && auto && !autoTried.has(key)) {
          autoTried.add(key);
          void make();
        }
      })
      .catch(() => live && setNote(null));
    return () => {
      live = false;
    };
    // 요약은 만든 때 기준: 글이 바뀔 때마다 다시 읽지 않는다 (make 는 일부러 뺀다)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, date, auto]);
  return { note, busy, make };
}

const AI_TAG: Record<string, string> = { 핵심: '', 주의: 'is-risk', '할 일': 'is-todo' };
function aiItems(body: string) {
  return body
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = /^\[(핵심|주의|할 일)\]\s*(.*)$/.exec(l);
      return { tag: m?.[1] ?? '', t: tidy(m ? m[2] : l) };
    });
}
const noteAt = (n: AiNote) => {
  const at = new Date(n.createdAt);
  return `${n.by ?? 'AI'} · ${at.getMonth() + 1}/${at.getDate()} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
};

/** AI 요약. cols = 신문 부제처럼 가로 칸 (A), list = 줄 목록 (B · C) */
function AiSum({ ai, cols }: { ai: AiArg; cols?: boolean }) {
  const { note, busy, make } = useAiNote(ai);
  const head = (
    <header className="tb-brief-aih">
      <h3>AI 요약</h3>
      <p>{note ? noteAt(note) : busy ? '요약하는 중' : note === null ? '아직 없어요' : ''}</p>
      {note ? (
        <button type="button" className="tb-btn tb-btn-text" disabled={busy} onClick={() => void make()}>
          {busy ? '요약하는 중…' : '다시 요약'}
        </button>
      ) : null}
    </header>
  );
  let inner: ReactNode;
  if (note === undefined)
    inner = (
      <SkWrap label="AI 요약을 불러오는 중" className="tb-brief-sk">
        <SkLines n={3} />
      </SkWrap>
    );
  else if (!note)
    inner = (
      <div className="tb-brief-ai0">
        <p>{busy ? 'AI가 브리핑을 요약하는 중이에요. 30초 정도 걸려요.' : 'AI 요약이 아직 없어요. 만들면 핵심 · 주의 · 할 일 3~5줄로 줄여 둬요.'}</p>
        <button type="button" className="tb-btn" disabled={busy} onClick={() => void make()}>
          {busy ? '요약하는 중…' : 'AI 요약 만들기'}
        </button>
      </div>
    );
  else {
    const it = aiItems(note.body);
    inner = (
      <ul className={cols ? 'tb-brief-deck' : 'tb-brief-ail'}>
        {it.map((x, i) => (
          <li key={i}>
            {x.tag ? <span className={`tb-lv ${AI_TAG[x.tag]}`}>{x.tag}</span> : null}
            <p>{x.t}</p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className={`tb-brief-ai ${cols ? 'is-cols' : ''}`}>
      {head}
      {inner}
    </div>
  );
}

/* =====================================================================
 * ① 윗부분 시안
 * ===================================================================== */
/** A 머리기사: 날짜 줄 · 인사 · 한 문장 제목 · 부제 · AI 요약 칸 */
function FrontA({ H, P, ai, at }: { H: Head; P: Play; ai: AiArg; at: string }) {
  return (
    <TbPanel className="tb-brief-a">
      <div className="tb-brief-mast">
        <p className="tb-brief-dl">
          {H.dateLine} · {at} 기준
        </p>
      </div>
      <p className="tb-brief-hi">{H.greet}</p>
      <h2 className="tb-brief-hl">{H.headline}</h2>
      <p className="tb-brief-sub">{H.sub}</p>
      {/* 듣기는 제목 바로 아래 왼쪽: 읽는 동안 오른쪽 아래에 뜨는 읽어주기 창에 가리지 않게 */}
      <div className="tb-brief-lis">
        <Listen P={P} />
        <p>
          기사마다 <Icon name="spk" size={14} /> 를 누르면 그 부분만 들어요
        </p>
      </div>
      <AiSum ai={ai} cols />
    </TbPanel>
  );
}

/** "9억 3,230만" 에서 억 · 만 단위 글자만 작게 */
function Won({ v }: { v: number | null }) {
  if (v == null || !isFinite(v)) return <>—</>;
  return (
    <>
      {man(Math.round(v))
        .split(/(억|만)/)
        .map((s, i) => (s === '억' || s === '만' ? <span key={i} className="tb-u">{s}</span> : s.trim()))}
    </>
  );
}

/** B 큰 숫자: 왼쪽 대표 숫자 + 숫자 여섯 줄, 오른쪽 AI 요약 + 듣기 */
function FrontB({ H, P, ai }: { H: Head; P: Play; ai: AiArg }) {
  return (
    <TbPanel className="tb-hero tb-brief-b">
      <div className="tb-hero-k">
        <p className="tb-hero-l">{H.big.label}</p>
        <p className="tb-hero-v">
          <Won v={H.big.v} />
        </p>
        <p className="tb-hero-d">
          {H.big.r != null ? <TbDelta v={H.big.r * 100} chip /> : null}
          <span>{H.big.r != null ? H.big.vs : H.big.note}</span>
        </p>
        <dl className="tb-kv">
          {H.kv.map((x) => (
            <div key={x.dt}>
              <dt>{x.dt}</dt>
              <dd>
                {x.s ? <span className={x.tone === 'down' ? 'is-down' : ''}>{x.s}</span> : null}
                {x.dd}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="tb-hero-c">
        <p className="tb-brief-dl">
          {H.dateLine} · {H.greet}
        </p>
        <div className="tb-brief-bai">
          <AiSum ai={ai} />
        </div>
        <div className="tb-brief-bplay">
          <Listen P={P} />
        </div>
      </div>
    </TbPanel>
  );
}

/** C 듣기 먼저: 큰 재생 버튼 + 부분별 재생 띠 (길이 = 읽는 시간), 아래 AI 요약 */
function FrontC({ H, P, ai, secs, at }: { H: Head; P: Play; ai: AiArg; secs: Sec[]; at: string }) {
  const len = (s: Sec) => s.speak.length;
  // 읽는 시간: 1분에 330자쯤 (옛 화면의 '약 N분'과 같은 기준), 5초 단위
  const secT = (s: Sec) => {
    const t = Math.max(5, Math.round(len(s) / 5.5 / 5) * 5);
    return t >= 60 ? `${Math.floor(t / 60)}분${t % 60 ? ` ${t % 60}초` : ''}` : `${t}초`;
  };
  return (
    <TbPanel className="tb-brief-c">
      <div className="tb-brief-cp">
        <Listen P={P} big />
        <div className="tb-brief-cpx">
          <p className="tb-brief-dl">
            {H.dateLine} · {at} 기준
          </p>
          <p className="tb-brief-hi">{H.headline}</p>
        </div>
      </div>
      <ol className="tb-brief-track" aria-label="부분별로 듣기">
        {secs.map((s) => {
          const on = P.onK === s.k;
          return (
            <li key={s.k} style={{ flexGrow: Math.max(len(s), 60) }} className={on ? 'is-on' : ''}>
              <button type="button" onClick={() => P.say(s)} title={`${s.k}만 듣기`}>
                <i />
                <b>{s.k}</b>
                <small>{secT(s)}</small>
              </button>
            </li>
          );
        })}
      </ol>
      <AiSum ai={ai} />
    </TbPanel>
  );
}

/* =====================================================================
 * ② 기사
 * ===================================================================== */
const GO: Partial<Record<Sec['kind'], (t: Tab) => [string, string]>> = {
  sales: (t) => (t === 'd' ? ['/sales?tab=daily', '일매출 보기'] : ['/sales?tab=month', '월매출 보기']),
  rev: () => ['/mkt/reply', '리뷰 답글 달기'],
  ord: () => ['/logi', '발주 보기'],
  store: () => ['/sales?tab=rank', '매출 순위 보기'],
  cal: () => ['/cal', '캘린더 열기'],
};

/** 기사 머리 숫자: 숫자 하나 + 작은 설명 (+ 오르내림) */
function Key({ s, C }: { s: Sec; C: Ctx }) {
  const { k, tab, H } = C;
  const R = k.ins?.reviews;
  // 매출 구성은 매출 기사와 같은 금액이라 숫자를 다시 쓰지 않는다 (P4)
  let v: ReactNode = s.kind === 'mix' ? null : s.big || null;
  let cap: ReactNode = null;
  if (s.kind === 'sales') {
    v = wonM(H.big.v);
    cap = H.big.r != null ? (
      <>
        <TbDelta v={H.big.r * 100} chip />
        {H.big.vs}
      </>
    ) : (
      H.big.label
    );
  } else if (s.kind === 'rev' && R) {
    const c = tab === 'd' ? null : tab === 'm' ? R.month : R.prevMonth;
    v = `${c ? c.n : R.yesterday}건`;
    cap = c ? (
      <>
        {tab === 'm' ? '이번 달' : `${Number(addYm(ymNow(), -1).slice(5))}월`} 새 리뷰 · <span className={c.neg ? 'is-down' : ''}>부정 {c.neg}건</span>
      </>
    ) : (
      '어제 새 리뷰 · 네이버 플레이스'
    );
  } else if (s.kind === 'ord' && k.orders) {
    const ym = tab === 'm' ? ymNow() : addYm(ymNow(), -1);
    const yd = addDays(today(), -1);
    const O = k.orders.filter((o) => okOrder(o) && (tab === 'd' ? o.orderDate === yd : o.orderDate.slice(0, 7) === ym));
    v = `${O.length}건`;
    cap = `${tab === 'd' ? '어제 발주' : tab === 'm' ? '이번 달 발주' : `${Number(ym.slice(5))}월 발주`} · ${wonW(sum(O.map((o) => o.total)))}`;
  } else if (s.kind === 'cal') {
    const c = calRows(C.cal);
    v = `${c?.todayEv.length ?? 0}건`;
    cap = '오늘 일정';
  } else if (s.kind === 'store') {
    const r = storeRank(k, tab === 'p' ? 'p' : 'm').rows[0];
    v = r ? r.n : null;
    cap = r ? `1위 · ${wonM(r.v)}` : null;
  }
  if (!v) return null;
  return (
    <div className="tb-brief-key">
      <p className="v">{v}</p>
      {cap ? <p className="c">{cap}</p> : null}
    </div>
  );
}

/** 기사 그림 */
function Fig({ s, C }: { s: Sec; C: Ctx }) {
  const { k, tab } = C;
  switch (s.kind) {
    case 'sales':
      return tab === 'd' ? <DayFig k={k} /> : <MonthFig k={k} tab={tab} />;
    case 'mix':
      return <MixFig k={k} />;
    case 'rev':
      return <RevFig k={k} tab={tab} />;
    case 'ord':
      return <OrdFig k={k} tab={tab} />;
    case 'store':
      return <RankFig k={k} tab={tab} />;
    case 'cal':
      return <CalFig cal={C.cal} />;
    default:
      return null;
  }
}
/** 기사 글: 일정은 첫 문장만 (나머지는 목록 그림에) */
function Txt({ s }: { s: Sec }) {
  const L = s.kind === 'cal' ? s.lines.slice(0, 1) : s.lines;
  return (
    <div className="tb-brief-txt">
      {L.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
    </div>
  );
}
function Go({ s, tab }: { s: Sec; tab: Tab }) {
  const g = GO[s.kind]?.(tab);
  if (!g) return null;
  return (
    <Link className="tb-btn tb-btn-text tb-brief-go" href={g[0]}>
      {g[1]}
      <Icon name="chevR" size={16} />
    </Link>
  );
}

/** 기사 하나 (A 신문 단). lead = 넓은 머리 기사, sub = 머리 기사 안에 붙이는 작은 기사(매출 구성) */
function Article({ s, C, P, lead, sub }: { s: Sec; C: Ctx; P: Play; lead?: boolean; sub?: Sec | null }) {
  const on = P.onK === s.k || (!!sub && P.onK === sub.k);
  return (
    <article className={`tb-brief-art ${lead ? `is-lead ${C.tab === 'd' ? 'is-split' : ''}` : ''} ${on ? 'is-on' : ''}`}>
      <header className="tb-brief-ah">
        <h3>{s.k}</h3>
        <Say s={s} P={P} />
      </header>
      <div className="tb-brief-ab">
        <div className="tb-brief-at">
          <Key s={s} C={C} />
          <Txt s={s} />
        </div>
        <Fig s={s} C={C} />
      </div>
      {sub ? (
        <div className="tb-brief-sub2">
          <header className="tb-brief-ah">
            <h4>{sub.k}</h4>
            <Say s={sub} P={P} />
          </header>
          <div className="tb-brief-ab">
            <Txt s={sub} />
            <Fig s={sub} C={C} />
          </div>
        </div>
      ) : null}
      <Go s={s} tab={C.tab} />
    </article>
  );
}

/** A 신문 단: 첫 줄은 매출(넓게) + 일정 또는 매장 순위, 다음 줄부터 둘씩, 마지막에 소식 */
function BodyPaper({ secs, C, P, news }: { secs: Sec[]; C: Ctx; P: Play; news: NewsData | null }) {
  const find = (kd: Sec['kind']) => secs.find((s) => s.kind === kd) ?? null;
  const lead = find('sales');
  const mix = find('mix');
  const side = find('cal') ?? find('store');
  const rest = secs.filter((s) => s !== lead && s !== mix && s !== side && s.kind !== 'news');
  const pairs: Sec[][] = [];
  for (let i = 0; i < rest.length; i += 2) pairs.push(rest.slice(i, i + 2));
  const fest = secs.find((s) => s.k === '축제') ?? null;
  if (!secs.length)
    return (
      <TbPanel>
        <p className="tb-empty">아직 브리핑할 내용이 없어요. 매출 · 리뷰 · 발주가 들어오면 여기에 기사로 정리해요.</p>
      </TbPanel>
    );
  return (
    <TbPanel className="tb-brief-paper">
      {lead ? (
        <div className={`tb-brief-rw ${side ? 'is-ls' : ''}`}>
          <Article s={lead} C={C} P={P} lead sub={mix} />
          {side ? <Article s={side} C={C} P={P} /> : null}
        </div>
      ) : null}
      {pairs.map((p) => (
        <div key={p[0].k} className="tb-brief-rw is-2">
          {p.map((s) => (
            <Article key={s.k} s={s} C={C} P={P} />
          ))}
        </div>
      ))}
      {news ? <NewsBlock n={news} fest={fest} P={P} secs={secs} /> : null}
    </TbPanel>
  );
}

/** B 한 줄 읽기: 들리는 순서대로 한 줄씩. 왼쪽 머리말 · 가운데 숫자와 글 · 오른쪽 그림 */
function BodyRead({ secs, C, P, news }: { secs: Sec[]; C: Ctx; P: Play; news: NewsData | null }) {
  const rows = secs.filter((s) => s.kind !== 'news');
  const fest = secs.find((s) => s.k === '축제') ?? null;
  if (!secs.length)
    return (
      <TbPanel>
        <p className="tb-empty">아직 브리핑할 내용이 없어요. 매출 · 리뷰 · 발주가 들어오면 여기에 한 줄씩 정리해요.</p>
      </TbPanel>
    );
  return (
    <TbPanel className="tb-brief-read">
      {rows.map((s) => (
        <article key={s.k} className={`tb-brief-line ${P.onK === s.k ? 'is-on' : ''}`}>
          <header className="tb-brief-ah">
            <h3>{s.k}</h3>
            <Say s={s} P={P} />
          </header>
          <div className="tb-brief-at">
            <Key s={s} C={C} />
            <Txt s={s} />
            <Go s={s} tab={C.tab} />
          </div>
          <div className="tb-brief-lf">
            <Fig s={s} C={C} />
          </div>
        </article>
      ))}
      {news ? <NewsBlock n={news} fest={fest} P={P} secs={secs} rows /> : null}
    </TbPanel>
  );
}

/* ---------- 소식 (옛 뉴스 카드: 누르면 기사 새 창) ---------- */
function NewsBlock({ n, fest, P, secs, rows }: { n: NewsData; fest: Sec | null; P: Play; secs: Sec[]; rows?: boolean }) {
  const G = newsGroups(n)!;
  const secK = (t: string) => secs.find((s) => s.k === t) ?? null;
  const list = (items: NewsData['news']['items']) => (
    <ul className="tb-brief-news">
      {items.map((i) => (
        <li key={i.link}>
          <a href={i.link} target="_blank" rel="noreferrer">
            {i.title}
          </a>
          <small>{i.date.slice(5).replace('-', '/')}</small>
        </li>
      ))}
    </ul>
  );
  const cols: { k: string; body: ReactNode; sec: Sec | null }[] = !G.ok
    ? [{ k: '뉴스', body: <p className="tb-brief-mut">{G.reason || '뉴스를 불러오지 못했어요.'}</p>, sec: null }]
    : !G.groups.length
      ? [{ k: '뉴스', body: <p className="tb-brief-mut">이번 주 새 소식이 없어요.</p>, sec: null }]
      : G.groups.map(([t, items]) => ({ k: t, body: list(items), sec: secK(t) }));
  if (fest) cols.push({ k: fest.k, body: <Txt s={fest} />, sec: fest });
  return (
    <section className={`tb-brief-nw ${rows ? 'is-rows' : ''}`}>
      <header className="tb-brief-nwh">
        <h3>소식</h3>
        <p>네이버 뉴스 · 최근 7일 · 제목을 누르면 기사가 새 창으로 열려요</p>
      </header>
      <div className="tb-brief-nwc">
        {cols.map((c) => (
          <div key={c.k} className={`tb-brief-nwi ${c.sec && P.onK === c.sec.k ? 'is-on' : ''}`}>
            <header className="tb-brief-ah">
              <h4>{c.k}</h4>
              {c.sec ? <Say s={c.sec} P={P} /> : null}
            </header>
            {c.body}
          </div>
        ))}
      </div>
    </section>
  );
}

/* =====================================================================
 * 기사 그림
 * ===================================================================== */
/** 매출 (오늘): 지난주 같은 요일 → 어제 8일 막대 + 오늘 실시간 한 줄 */
function DayFig({ k }: { k: KkData }) {
  const D = dayBars(k);
  const mx = Math.max(...D.map((x) => x.v ?? 0));
  const live = k.ins?.live;
  if (!mx) return null;
  return (
    <figure className="tb-brief-fig">
      <div className="tb-brief-bars" role="img" aria-label={D.map((x) => `${x.lab} ${x.v == null ? '없음' : wonS(x.v)}`).join(', ')}>
        {D.map((x) => (
          <div key={x.d} className={`b ${x.last ? 'is-last' : x.ref ? 'is-ref' : ''}`} title={`${x.lab}(${x.dow}) ${x.v == null ? '없음' : wonS(x.v)}`}>
            <span className="n">{x.last || x.ref ? (x.v == null ? '—' : wonS(x.v)) : ''}</span>
            <i style={{ height: `${x.v ? Math.max(4, Math.round((x.v / mx) * 72)) : 0}px` }} />
            <span className="d">{x.d === addDays(today(), -1) ? '어제' : x.dow}</span>
          </div>
        ))}
      </div>
      <figcaption className="tb-legend">
        <span>
          <i className="tb-sw tb-brief-sw-last" />
          어제
        </span>
        <span>
          <i className="tb-sw tb-brief-sw-ref" />
          지난주 같은 요일
        </span>
        <span className="tb-brief-live">
          {live ? (
            <>
              오늘 지금까지 <b>{wonW(live.total)}</b> · {live.stores.length}곳 실시간
            </>
          ) : (
            '오늘 매출은 10시부터 집계해요'
          )}
        </span>
      </figcaption>
    </figure>
  );
}

/** 매출 (이번 달 · 저번 달): 하루 매출 막대 + 하루 평균 선 */
function MonthFig({ k, tab }: { k: KkData; tab: 'm' | 'p' }) {
  const M = monthBars(k, tab);
  const mx = Math.max(...M.days.map((x) => x.v ?? 0));
  if (!mx) return null;
  const H = 112;
  return (
    <figure className="tb-brief-fig">
      <div className="tb-brief-mbars" style={{ height: H }} role="img" aria-label={`하루 평균 ${wonS(M.avg)}`}>
        <span className="avg" style={{ bottom: `${(M.avg / mx) * H}px` }}>
          <em>하루 평균 {wonS(M.avg)}</em>
        </span>
        {M.days.map((x) => (
          <div key={x.d} className={`b ${x.d === M.last && tab === 'm' ? 'is-last' : ''} ${x.v == null ? 'is-off' : ''}`} title={`${Number(x.d.slice(8))}일(${x.dow}) ${x.v == null ? '아직' : wonS(x.v)}`}>
            <i style={{ height: `${x.v ? Math.max(2, (x.v / mx) * H) : 0}px` }} />
          </div>
        ))}
      </div>
      <div className="tb-brief-mx">
        {M.days.map((x, i) => (
          <span key={x.d}>{i === 0 || (i + 1) % 5 === 0 ? i + 1 : ''}</span>
        ))}
      </div>
      <figcaption className="tb-legend">
        <span>
          <i className="tb-sw tb-sw-bar" />
          하루 매출
        </span>
        {tab === 'm' ? (
          <span>
            <i className="tb-sw tb-brief-sw-off" />
            아직 안 온 날
          </span>
        ) : null}
      </figcaption>
    </figure>
  );
}

/** 매출 구성: 홀 · 배달 · 포장 나눔 막대 */
function MixFig({ k }: { k: KkData }) {
  const m = mixParts(k);
  if (!m || !m.tot) return null;
  const cls = ['p1', 'p2', 'p3'];
  return (
    <figure className="tb-brief-fig">
      <div className="tb-brief-mix" role="img" aria-label={m.parts.map((p) => `${p.n} ${Math.round((p.v / m.tot) * 100)}%`).join(', ')}>
        {m.parts.map((p, i) => (p.v > 0 ? <i key={p.n} className={cls[i]} style={{ flexGrow: p.v }} /> : null))}
      </div>
      <dl className="tb-brief-mixl">
        {m.parts.map((p, i) => (
          <div key={p.n}>
            <dt>
              <i className={`tb-sw ${cls[i]}`} />
              {p.n}
            </dt>
            <dd>
              <b>{Math.round((p.v / m.tot) * 100)}%</b> {wonW(p.v)}
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

/** 리뷰: 긍정 · 보통 · 부정 막대 (+ 오늘 탭은 부정 리뷰 매장) */
function RevFig({ k, tab }: { k: KkData; tab: Tab }) {
  const R = k.ins?.reviews;
  if (!R) return null;
  const c = tab === 'd' ? R.d7 : tab === 'm' ? R.month : R.prevMonth;
  const parts = [
    ['pos', '긍정', c.pos],
    ['neu', '보통', c.neu],
    ['neg', '부정', c.neg],
  ] as const;
  return (
    <figure className="tb-brief-fig">
      {c.n ? (
        <>
          <p className="tb-brief-fc">{tab === 'd' ? `최근 7일 ${c.n}건` : `${c.n}건`}</p>
          <div className="tb-brief-rev" role="img" aria-label={parts.map(([, n, v]) => `${n} ${v}건`).join(', ')}>
            {parts.map(([key, , v]) => (v > 0 ? <i key={key} className={key} style={{ flexGrow: v }} /> : null))}
          </div>
          <p className="tb-legend">
            {parts.map(([key, n, v]) => (
              <span key={key}>
                <i className={`tb-sw tb-brief-sw-${key}`} />
                {n} {v}
              </span>
            ))}
          </p>
        </>
      ) : null}
      {tab === 'd' ? <Quotes k={k} /> : null}
      {tab === 'd' && R.neg7.length ? (
        <p className="tb-brief-negs">
          <span>부정 리뷰 매장</span>
          {R.neg7.map((x) => (
            <span key={x.name} className="tb-lv is-risk">
              {tidy(x.name)} {x.n}건
            </span>
          ))}
        </p>
      ) : null}
    </figure>
  );
}

/** 손님 목소리: 최근 리뷰 두 개 (답글 안 단 부정 리뷰부터) */
function Quotes({ k }: { k: KkData }) {
  const L = (k.ins?.reviews.recent ?? []).filter((r) => r.body.trim());
  const rank = (r: (typeof L)[number]) => (r.s === 'neg' ? 0 : r.s === 'neu' ? 2 : 3) - (r.replied ? 0 : 1);
  const pick = [...L].sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at)).slice(0, 2);
  if (!pick.length) return null;
  return (
    <ul className="tb-brief-q" aria-label="최근 리뷰">
      {pick.map((r) => (
        <li key={r.id}>
          <p>“{r.body}”</p>
          <span>
            {tidy(r.store)}
            {r.rating ? ` · 별 ${r.rating}개` : ''} · {Number(r.at.slice(5, 7))}/{Number(r.at.slice(8, 10))}
            {r.s === 'neg' ? <em className="tb-lv is-risk">부정</em> : null}
            {r.replied ? null : <em className="tb-lv">답글 전</em>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** 발주 상태 판: 매장마다 칸 하나 (발주함 · 없음 · 오래 없음 · 오픈 준비) */
function OrdFig({ k, tab }: { k: KkData; tab: Tab }) {
  const B = orderBoard(k, tab);
  if (!B || !B.length) return null;
  const arrive = B.filter((x) => x.arrive).length;
  const has = (lv: string) => B.some((x) => x.lv === lv);
  return (
    <figure className="tb-brief-fig">
      <ul className="tb-brief-ord" aria-label="매장별 발주">
        {B.map((x) => (
          <li key={x.id} className={`is-${x.lv}`} title={x.arrive ? `${x.n} · 오늘 도착` : x.n}>
            <b>{x.n}</b>
            <span>{x.note}</span>
          </li>
        ))}
      </ul>
      <figcaption className="tb-legend">
        <span>
          <i className="tb-sw tb-brief-sw-ok" />
          {tab === 'd' ? '어제 발주함' : '발주함'}
        </span>
        {has('none') ? (
          <span>
            <i className="tb-sw tb-brief-sw-none" />
            {tab === 'd' ? '어제는 없음' : '없음'}
          </span>
        ) : null}
        {has('gap') ? (
          <span>
            <i className="tb-sw tb-brief-sw-gap" />
            {tab === 'd' ? '일주일 넘게 없음' : '한 번도 없음'}
          </span>
        ) : null}
        {has('prep') ? (
          <span>
            <i className="tb-sw tb-brief-sw-prep" />
            오픈 준비
          </span>
        ) : null}
        {tab === 'd' && arrive ? <span>오늘 도착 {arrive}곳</span> : null}
      </figcaption>
    </figure>
  );
}

/** 매장 순위 막대 (1~3위 진하게) */
function RankFig({ k, tab }: { k: KkData; tab: Tab }) {
  const R = storeRank(k, tab === 'p' ? 'p' : 'm');
  if (!R.rows.length) return null;
  return (
    <figure className="tb-brief-fig">
      <ol className="tb-brief-rank">
        {R.rows.map((r, i) => (
          <li key={r.n} className={i < 3 ? 'is-top' : ''}>
            <span className="o">{i + 1}</span>
            <span className="n">{r.n}</span>
            <span className="b">
              <i style={{ width: `${(r.v / R.max) * 100}%` }} />
            </span>
            <span className="v">{wonS(r.v)}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

/** 일정 목록: 오늘 (시간순) + 이번 주 남은 것 */
function CalFig({ cal }: { cal: CalData | null }) {
  const c = calRows(cal);
  if (!c) return null;
  const row = (e: { id: string; at: string; t: string; loc: string | null }) => (
    <li key={e.id}>
      <span className="at">{e.at}</span>
      <span className="t">
        {tidy(e.t)}
        {e.loc ? <small>{tidy(e.loc)}</small> : null}
      </span>
    </li>
  );
  return (
    <figure className="tb-brief-fig">
      {c.todayEv.length ? <ul className="tb-brief-cal">{c.todayEv.map(row)}</ul> : null}
      {c.later.length ? (
        <>
          <p className="tb-brief-fc">이번 주 남은 일정</p>
          <ul className="tb-brief-cal is-later">{c.later.map(row)}</ul>
        </>
      ) : null}
    </figure>
  );
}

/* =====================================================================
 * ③ 오늘 챙길 일 (대시보드 '챙길 일'과 같은 목록. 누르면 그 메뉴로)
 * ===================================================================== */
const TODO_LV: Record<string, [string, string]> = { red: ['급함', 'is-risk'], yel: ['확인', 'is-warn'], blu: ['새로', 'is-todo'] };
function TodoPanel({ k }: { k: KkData }) {
  const router = useRouter();
  const all = alertsList(k);
  const care = careStores(k);
  const [more, setMore] = useState(false);
  const it = more ? all : all.slice(0, 6);
  return (
    <TbPanel
      title="오늘 챙길 일"
      note={all.length ? `${all.length}개 · 매장 ${care.length}곳` : '없어요'}
      actions={
        all.length > 6 ? (
          <button type="button" className="tb-btn tb-btn-text" onClick={() => setMore(!more)}>
            {more ? '여섯 개만 보기' : `${all.length}개 모두 보기`}
          </button>
        ) : null
      }
    >
      {all.length ? (
        <ul className="tb-brief-todo">
          {it.map((a, i) => {
            const [l, c] = TODO_LV[a.c] ?? ['확인', ''];
            return (
              <li key={i}>
                <button type="button" onClick={() => router.push(a.go)}>
                  <span className={`tb-lv ${c}`}>{l}</span>
                  <span className="t">
                    {tidy(a.t)}
                    <small>{tidy(a.s)}</small>
                  </span>
                  <Icon name="chevR" size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tb-empty">오늘 챙길 일이 없어요. 매장 진단 · 계약 · 리뷰 · 승인에서 생기면 여기에 모여요.</p>
      )}
    </TbPanel>
  );
}
