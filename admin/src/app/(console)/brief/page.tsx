'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast, SkCards, SkKpis, SkWrap } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { addDays, addYm, DOW, greeting, kstHour, man, sum, today, ymNow } from '../_dash/kk';
import { brandSales, dailySum, heroSales, okOrder, useKkData, type KkData, type OrderRow } from '../_dash/data';
import { goHref, Pc, Svg } from '../_dash/ui';
import { speakText, speakingTitle, stopSpeak, useVoice } from '../_dash/voice';
import { alertsList } from '../_dash/dashboard';
import { buildDayBriefing, buildMonthBriefing, buildPrevMonthBriefing, type CalData, type NewsData } from './build';
import { PHASE2 } from '@/lib/phase';
import { useSkin } from '@/design/skin';
import { BriefN } from './v2/brief-n';

type Tab = 'd' | 'p' | 'm';

/** 브리핑 카드 머리 아이콘 (기존 BF_IC) */
const BF_IC: Record<string, [string, string, string]> = {
  매출: ['sales', '#fff1ec', '#ef4a2f'],
  리뷰: ['star', '#fff7e0', '#d99a00'],
  물류: ['logi', '#eaf7f0', '#109a5b'],
  발주: ['logi', '#eaf7f0', '#109a5b'],
  '가맹 계약': ['contract', '#eef3ff', '#2f6bed'],
  계약: ['contract', '#eef3ff', '#2f6bed'],
  로열티: ['acct', '#f3eefe', '#7a4ce0'],
  미수: ['acct', '#f3eefe', '#7a4ce0'],
  상권: ['area', '#e9f6fb', '#1287b5'],
  마케팅: ['mkt', '#fdeef4', '#d33c79'],
  '외식 트렌드': ['menu', '#f0f2f5', '#4b5563'],
  뉴스: ['menu', '#f0f2f5', '#4b5563'],
  축제: ['cal', '#fff4e5', '#d97706'],
  일정: ['cal', '#fff4e5', '#d97706'],
};
function BfIcon({ k }: { k: string }) {
  const f = Object.keys(BF_IC).find((x) => k.indexOf(x) >= 0);
  const [ic, bg, fg] = f ? BF_IC[f] : ['brief', '#f0f2f5', '#4b5563'];
  return (
    <span className="bf-ic" style={{ background: bg, color: fg }}>
      <Svg k={ic} s={18} />
    </span>
  );
}
/** 브리핑 문장을 "매출: …" 같은 머리말 단위 카드로 나눈다 (기존 bfSections) */
function bfSections(t: string) {
  const sents = String(t || '')
    .replace(/([다요]\.|\?)\s+/g, '$1\n')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  const out: { k: string; lines: string[] }[] = [];
  let cur: { k: string; lines: string[] } | null = null;
  sents.forEach((s, i) => {
    const m = s.match(/^([가-힣A-Za-z ]{1,8}):\s*(.*)$/);
    if (m) {
      cur = { k: m[1].trim(), lines: [m[2]] };
      out.push(cur);
    } else if (i === 0 || /브리핑도 해드릴까요|브리핑입니다/.test(s)) {
      /* 인사말 · 마무리 */
    } else if (cur) cur.lines.push(s);
    else {
      cur = { k: '요약', lines: [s] };
      out.push(cur);
    }
  });
  return out;
}
function bfBig(lines: string[]) {
  const m = lines.join(' ').match(/(\d[\d,.]*\s?억\s?\d[\d,]*\s?만\s?원|\d[\d,.]*\s?(억|만)?\s?원|\d+\s?건)/);
  return m ? m[1] : '';
}
const dtLabel = (ms: number) => {
  const d = new Date(ms + 9 * 3600e3).toISOString();
  return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16);
};

/** 오늘의 브리핑: 오늘 · 저번 달 · 이번 달 (기존 viewBrief). ?tab=p|m 으로 탭 유지. 2차 시안(skin=n)은 v2/brief-n.tsx */
export default function BriefPage() {
  const skin = useSkin();
  return skin === 'n' ? <BriefN /> : <BriefLegacy />;
}

function BriefLegacy() {
  return (
    <Suspense>
      <BriefView />
    </Suspense>
  );
}

function BriefView() {
  const router = useRouter();
  const params = useSearchParams();
  const tab = (['d', 'p', 'm'].includes(params.get('tab') ?? '') ? params.get('tab') : 'd') as Tab;
  const setTab = (t: Tab) => router.replace(t === 'd' ? '/brief' : `/brief?tab=${t}`, { scroll: false });
  const { me } = useMe();
  // 브리핑 문장은 인사이트(리뷰 · SNS · 실시간)까지 모아 한 번에 만든다
  const k = useKkData({ waitIns: true });
  const ceo = me?.user.name ?? '대표';
  useVoice();

  // 뉴스 · 매장 근처 축제 (서버가 1시간 · 6시간 담아 둔다). 못 받아도 브리핑은 그대로
  const [news, setNews] = useState<NewsData | null>(null);
  useEffect(() => {
    api<NewsData>('news')
      .then(setNews)
      .catch(() => setNews(null));
  }, []);

  // 일정: 오늘 ~ 6일 뒤 (캘린더 권한이 없거나 못 받으면 일정 문장만 뺀다)
  const [cal, setCal] = useState<CalData | null>(null);
  useEffect(() => {
    const td0 = today();
    api<CalData>(`calendar/events?from=${td0}&to=${addDays(td0, 6)}`)
      .then(setCal)
      .catch(() => setCal(null));
  }, []);

  const texts = useMemo(() => {
    if (k.loading || k.error) return null;
    return { t: buildDayBriefing(k, ceo, news, cal), m: buildMonthBriefing(k), p: buildPrevMonthBriefing(k) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k.at, k.loading, k.error, ceo, news, cal]);

  const td = today();
  if (!texts) {
    return (
      <>
        <div className="bf-hero">
          <div className="d">{dLabelLong(td)}</div>
          <div className="t">{k.error ? '브리핑을 만들지 못했어요' : '오늘의 브리핑을 만드는 중…'}</div>
          <div className="s">{k.error || (PHASE2 ? '매출 · 리뷰 · 발주 · 계약 · 뉴스를 모으고 있어요' : '매출 · 리뷰 · 발주 · 뉴스를 모으고 있어요')}</div>
        </div>
        {!k.error && (
          <SkWrap label="브리핑을 만드는 중" className="sk-page" >
            <SkKpis n={4} />
            <SkCards n={4} cols={2} lines={4} />
          </SkWrap>
        )}
      </>
    );
  }

  const txt = tab === 'm' ? texts.m : tab === 'p' ? texts.p : texts.t;
  const hr = kstHour();
  const night = hr >= 19 || hr < 6;
  const d = new Date(td + 'T12:00:00+09:00');
  const secs = bfSections(txt);
  const mins = Math.max(1, Math.round(String(txt || '').length / 330));
  const title = tab === 'm' ? '이번 달 브리핑' : tab === 'p' ? '저번 달 브리핑' : '오늘의 브랜드 브리핑';
  const playing = speakingTitle() === title;

  // 첫 줄 (매출 요약)
  let head: React.ReactNode = null;
  if (tab === 'p') {
    const pm = addYm(ymNow(), -1),
      cur = brandSales(k, pm),
      pv = brandSales(k, addYm(pm, -1)),
      ly = brandSales(k, addYm(pm, -12));
    if (cur)
      head = (
        <>
          {Number(pm.slice(5))}월 매출 <em>{man(Math.round(cur))}</em>
          <br />
          <span style={{ opacity: 0.85, fontSize: 13.5 }}>
            {pv ? (
              <>
                전달보다 <Pc v={cur / pv - 1} cls="b" />
              </>
            ) : null}
            {pv && ly ? ' · ' : ''}
            {ly ? (
              <>
                작년 {Number(pm.slice(5))}월보다 <Pc v={cur / ly - 1} cls="b" />
              </>
            ) : null}
          </span>
        </>
      );
  } else {
    const HS = heroSales(k);
    if (HS) {
      const parts: React.ReactNode[] = [];
      if (HS.pm)
        parts.push(
          <span key="pm">
            지난달 같은 기간보다 <Pc v={HS.mtd / HS.pm - 1} cls="b" />
          </span>,
        );
      if (HS.lw)
        parts.push(
          <span key="lw">
            {/^어제/.test(HS.ydLabel) ? '어제는' : HS.ydLabel + '은'} 지난주 같은 요일보다 <Pc v={HS.yday / HS.lw - 1} cls="b" />
          </span>,
        );
      if (HS.proj) parts.push(<span key="pj">이 속도면 {HS.M}월 약 {man(Math.round(HS.proj / 100) * 100)}</span>);
      parts.push(
        <span key="n">
          {HS.nSt}곳 기준{HS.partial ? ' (POS 연동 전 매장 제외)' : ''}
        </span>,
      );
      head = (
        <>
          {HS.M}월 매출 <em>{man(Math.round(HS.mtd))}</em> · {HS.ydLabel} <em>{man(Math.round(HS.yday))}</em>
          <br />
          <span style={{ opacity: 0.85, fontSize: 13.5 }}>{parts.flatMap((x, i) => (i ? [' · ', x] : [x]))}</span>
        </>
      );
    }
  }

  // 오늘 탭 KPI
  const yd = addDays(td, -1);
  const ydS = dailySum(k, yd);
  const lwS = dailySum(k, addDays(yd, -7));
  const ydPct = ydS && lwS && lwS.tot ? ydS.tot / lwS.tot - 1 : null;
  const ordY: OrderRow[] = (k.orders ?? []).filter((o) => o.orderDate === yd && okOrder(o));
  const careStores = [...new Set(alertsList(k).map((a) => a.store).filter((x): x is string => !!x))];
  const kp = (l: string, v: React.ReactNode, x: React.ReactNode) => (
    <div className="card" key={l}>
      <div className="l">{l}</div>
      <div className="v">{v}</div>
      <div className="x">{x}</div>
    </div>
  );

  return (
    <>
      <div className={`bf-hero${night ? ' night' : ''}`}>
        <div className="bf-seg">
          <button className={tab === 'd' ? 'on' : ''} onClick={() => setTab('d')}>
            오늘
          </button>
          <button className={tab === 'p' ? 'on' : ''} onClick={() => setTab('p')}>
            저번 달
          </button>
          <button className={tab === 'm' ? 'on' : ''} onClick={() => setTab('m')}>
            이번 달
          </button>
        </div>
        <div className="d">
          {d.getMonth() + 1}월 {d.getDate()}일 {DOW[d.getDay()]}요일 · {tab === 'm' ? '이번 달 브리핑' : tab === 'p' ? '저번 달 브리핑' : '오늘의 브리핑'}
        </div>
        <div className="t">
          {greeting(hr)}, {ceo} 대표님
        </div>
        <div className="s">{head}</div>
        <div className="bf-play" onClick={() => (playing ? stopSpeak() : void speakText(txt, title))}>
          <span className="pb">
            {playing ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="5" width="4" height="14" rx="1" />
                <rect x="14" y="5" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" />
              </svg>
            )}
          </span>
          <span>
            <b>{playing ? '읽어 드리는 중' : tab === 'm' ? '이번 달 브리핑 듣기' : tab === 'p' ? '저번 달 브리핑 듣기' : '오늘 브리핑 듣기'}</b>
            <small>
              {playing ? (
                <>
                  <span className="bf-eq">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>{' '}
                  누르면 멈춰요
                </>
              ) : (
                <>약 {mins}분 · 밝은 여성 목소리</>
              )}
            </small>
          </span>
        </div>
      </div>

      {tab === 'd' ? (
        <div className="bf-k">
          {kp(
            '어제 매출',
            ydS ? man(Math.round(ydS.tot * 10) / 10) : '—',
            ydS ? (
              <>
                {ydS.n}곳
                {ydPct != null ? (
                  <>
                    {' · 지난주 같은 요일 '}
                    <span className={ydPct >= 0 ? 'grn' : 'red'}>
                      {ydPct >= 0 ? '▲' : '▼'}
                      {Math.abs(ydPct * 100).toFixed(0)}%
                    </span>
                  </>
                ) : null}
              </>
            ) : (
              '아직 안 들어왔어요'
            ),
          )}
          {k.ins?.live
            ? kp('오늘 매출', man(Math.round(k.ins.live.total / 1000) / 10), k.ins.live.stores.length + '곳 · 실시간')
            : kp('오늘 매출', '—', '10시부터 집계')}
          {kp('어제 발주', ordY.length ? man(Math.round(sum(ordY.map((o) => o.total || 0)) / 1e4)) : '0', ordY.length + '건')}
          {kp(
            '어제 새 리뷰',
            k.ins ? k.ins.reviews.yesterday + '건' : '—',
            k.ins?.reviews.neg7.length ? <span className="red">최근 7일 부정 {sum(k.ins.reviews.neg7.map((x) => x.n))}건</span> : '네이버 플레이스',
          )}
          {kp('챙길 매장', careStores.length + '곳', careStores.length ? careStores.slice(0, 2).join(' · ') + (careStores.length > 2 ? ' 외' : '') : '없어요')}
        </div>
      ) : null}

      <AiNoteCard
        key={tab}
        kind={tab === 'd' ? 'brief.day' : 'brief.month'}
        date={tab === 'd' ? td : `${tab === 'p' ? addYm(ymNow(), -1) : ymNow()}-01`}
        text={`${title}\n${txt}`}
        auto={tab === 'd'}
      />

      <div className="bf-grid">
        {secs.map((s, i) => {
          const big = bfBig(s.lines);
          return (
            <div className="card bf-sec" key={s.k + i}>
              <div className="hd">
                <BfIcon k={s.k} />
                <b>{s.k}</b>
              </div>
              {big ? <div className="big">{big}</div> : null}
              {s.lines.map((l, j) => (
                <p key={j}>{l}</p>
              ))}
            </div>
          );
        })}
      </div>

      <TodoCard k={k} />

      {tab === 'd' && <NewsCard n={news} />}

      <div className="row" style={{ marginTop: 12 }}>
        <span className="xs mut grow">{dtLabel(k.at)} 기준 · 시트 매출 · POS · 리뷰 · 발주 · {PHASE2 ? '계약 · ' : ''}뉴스</span>
        <button
          className="btn sm ghost"
          onClick={() => {
            k.reload();
            toast('새로 만드는 중…');
          }}
        >
          새로고침
        </button>
      </div>
    </>
  );
}

interface AiNote {
  title: string | null;
  body: string;
  by: string | null;
  createdAt: string;
}

/** 한 번 자동으로 만든 날짜 · 종류 (같은 화면을 다시 열어도 또 만들지 않게) */
const autoTried = new Set<string>();

/**
 * 브리핑 AI 요약: 화면이 만든 브리핑 문장을 서버 AI 가 3~5줄([핵심] [주의] [할 일])로 줄여 남긴다(ai/notes/brief).
 * 오늘 탭은 그날 요약이 없으면 처음 열 때 한 번 자동으로 만든다. 이번 달 · 저번 달은 버튼으로.
 */
function AiNoteCard({ kind, date, text, auto }: { kind: string; date: string; text: string; auto?: boolean }) {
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
    api<AiNote | null>(`ai/notes/latest?kind=${kind}&date=${date}`)
      .then((r) => {
        if (!live) return;
        // 요약이 없으면 서버가 빈 응답(null)을 돌려준다: undefined 로 남으면 카드가 숨으니 null 로
        const n = r ?? null;
        setNote(n);
        const k = `${kind}:${date}`;
        if (!n && auto && !autoTried.has(k)) {
          autoTried.add(k);
          void make();
        }
      })
      .catch(() => live && setNote(null));
    return () => {
      live = false;
    };
    // text 가 바뀔 때마다 다시 읽지 않는다 (요약은 만든 때 기준)
  }, [kind, date, auto]); // make 는 일부러 뺀다
  if (note === undefined) return null;
  if (!note) {
    return (
      <div className="card row" style={{ marginTop: 16, gap: 8 }}>
        <span className="sm mut grow">{busy ? 'AI 가 브리핑을 요약하는 중… (30초 정도)' : 'AI 요약이 아직 없어요.'}</span>
        <button className="btn sm" disabled={busy} onClick={() => void make()}>
          {busy ? '요약하는 중…' : 'AI 요약 만들기'}
        </button>
      </div>
    );
  }
  const at = new Date(note.createdAt);
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3 style={{ marginBottom: 10 }}>
        {note.title || 'AI 요약'}{' '}
        <span className="r xs mut row" style={{ gap: 8, alignItems: 'center' }}>
          {note.by ?? 'AI'} · {at.getMonth() + 1}/{at.getDate()} {String(at.getHours()).padStart(2, '0')}:{String(at.getMinutes()).padStart(2, '0')}
          <button className="btn sm ghost" disabled={busy} onClick={() => void make()}>
            {busy ? '요약하는 중…' : '다시 요약'}
          </button>
        </span>
      </h3>
      {note.body
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l, i) => {
          // [핵심] [주의] [할 일] 머리는 색 배지로, 본문은 배지 옆에 줄 맞춰
          const m = /^\[(핵심|주의|할 일)\]\s*(.*)$/.exec(l);
          const cls = m?.[1] === '주의' ? 'red' : m?.[1] === '할 일' ? 'blu' : 'grn';
          return (
            <div key={i} className="sm" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '7px 0', lineHeight: 1.6, borderTop: i ? '1px solid var(--line, rgba(127,127,127,.15))' : undefined }}>
              {m ? (
                <span className={`tag ${cls}`} style={{ flex: '0 0 auto', minWidth: 48, textAlign: 'center' }}>
                  {m[1]}
                </span>
              ) : null}
              <span style={{ flex: 1, minWidth: 0 }}>{m ? m[2] : l}</span>
            </div>
          );
        })}
    </div>
  );
}

/** 뉴스 · 매장 근처 축제 목록 (누르면 기사 · 검색) */
function NewsCard({ n }: { n: NewsData | null }) {
  if (!n) return null;
  const items = n.news.items;
  return (
    <div style={{ marginTop: 16 }}>
      <div className="card">
        <h3>
          뉴스 <span className="r xs mut">네이버 뉴스 · 최근 7일</span>
        </h3>
        {!n.news.ok ? (
          <div className="sm mut">{n.news.reason}</div>
        ) : !items.length ? (
          <div className="sm mut">이번 주 새 소식이 없어요.</div>
        ) : (
          items.map((i) => (
            <a key={i.link} className="bf-todo" href={i.link} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
              <span className="tx">
                {i.title}
                <small>
                  {i.topic} · {i.date.slice(5).replace('-', '/')}
                </small>
              </span>
              <span className="mut">›</span>
            </a>
          ))
        )}
      </div>
      {/* 매장 근처 축제: 지금 꺼 둠 (2026-12-16). 다시 켜려면 서버 NewsService.all() 과 함께 이 카드를 되살린다
      <div className="card">
        <h3>
          매장 근처 축제 <span className="r xs mut">관광공사 · 15km 안 · 30일</span>
        </h3>
        {!n.festivals.ok ? (
          <div className="sm mut">{n.festivals.reason}</div>
        ) : !fest.length ? (
          <div className="sm mut">가까운 매장 근처에 열리는 축제가 없어요.</div>
        ) : (
          fest.map((f) => (
            <a key={f.title} className="bf-todo" href={f.link} target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "none" }}>
              <span className="tx">
                {f.title}
                <small>
                  {f.start.slice(5).replace('-', '/')}~{f.end.slice(5).replace('-', '/')} · {f.store}에서 {f.km}km
                </small>
              </span>
              <span className="mut">›</span>
            </a>
          ))
        )}
      </div>
      */}
    </div>
  );
}

const dLabelLong = (td: string) => {
  const d = new Date(td + 'T12:00:00+09:00');
  return `${d.getMonth() + 1}/${d.getDate()}(${DOW[d.getDay()]})`;
};

/** 아이콘: 챙길 일이 가리키는 메뉴로 고른다 */
const TODO_IC: [string, string, string, string][] = [
  ['/sales', 'sales', '#fff1ec', '#ef4a2f'],
  ['/mkt', 'star', '#fff7e0', '#d99a00'],
  ['/sv', 'sv', '#eaf7f0', '#109a5b'],
  ['/notice', 'notice', '#eef3ff', '#2f6bed'],
  ['/open', 'area', '#e9f6fb', '#1287b5'],
];

/**
 * 오늘 챙길 일 (기존: 매장 진단 · 법정 일정 · SV 개선 요청 · 점주 요청 · 창업 문의).
 * 대시보드 '챙길 일'과 같은 목록이다. 하나도 없으면 기존처럼 카드를 숨긴다.
 */
function TodoCard({ k }: { k: KkData }) {
  const router = useRouter();
  const it = alertsList(k).slice(0, 6);
  if (!it.length) return null;
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>
        오늘 챙길 일 <span className="r xs mut">{it.length}개</span>
      </h3>
      {it.map((a, i) => {
        const [, ic, bg, fg] = TODO_IC.find(([p]) => a.go.startsWith(p)) ?? ['', 'brief', '#f0f2f5', '#4b5563'];
        return (
          <div key={i} className="bf-todo" onClick={() => router.push(a.go)}>
            <span className="bf-ic" style={{ background: bg, color: fg }}>
              <Svg k={ic} s={17} />
            </span>
            <span className="tx">
              {a.t}
              <small>{a.s}</small>
            </span>
            <span className="mut">›</span>
          </div>
        );
      })}
    </div>
  );
}
