'use client';

import './dash-n.css';
import './dash-krea.css';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon, SkChart, SkKpis, SkList, SkWrap, TbDelta, TbPanel, TbSpark, TbTrendChart } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useBadges } from '@/lib/badges';
import { PHASE2 } from '@/lib/phase';
import { orbTap } from '@/components/wake';
import { ExportModal } from '../../sales/export';
import { useAcctStats, type AcctStats } from '../acct-stats';
import { lastSalesYm, openStores, ORDER_KO, salesOf, useKkData, type KkData, type OrderRow } from '../data';
import { addDays, addYm, fmt, kstHour, sum, today, ymNow } from '../kk';
import { askAi, Svg } from '../ui';
import {
  dayName,
  flowModel,
  hm,
  LV_NAME,
  md,
  moreModel,
  orderModel,
  pct,
  posFail,
  ratio,
  todoModel,
  won1,
  wonW,
  type Conn,
  type FlowM,
  type MoreM,
  type OrderM,
  type Todo,
} from './dash-model';

/* =====================================================================
 * 대시보드 2차 (skin=n, 2026-12-19 다시 짬). 옛 대시보드의 구성 · 순서를 그대로 살리고 모양만 2차로 다듬었다.
 *  (밤샘 작업의 '할 일 중심' 재구성은 사용자가 원본 쪽을 골라 지웠다. 되돌릴 때는 백업 dash-n.before-orig.tsx)
 * 계산은 dash-model.ts 와 옛 dashboard.tsx 와 같은 기준.
 * ===================================================================== */

const clock = (t: string | number | null | undefined) =>
  t == null || t === '' || t === 0 ? '' : new Date(t).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' });
const lvCls = (l: string) => (l === 'risk' ? 'is-risk' : l === 'warn' ? 'is-warn' : l === 'ok' ? 'is-ok' : '');

/** "9억 3,230만" 에서 단위 글자(억 · 만)만 한 단계 작게. 값은 만원 */
function Won({ v }: { v: number | null | undefined }) {
  if (v == null || !isFinite(v) || !v) return <>—</>;
  return (
    <>
      {won1(v)
        .split(/(억|만)/)
        .map((s, i) => (s === '억' || s === '만' ? <span key={i} className="tb-u">{s}</span> : s))}
    </>
  );
}
/** 오르내림 글자 (+3.2% · −1.0%). 색은 is-up · is-down */
function Dv({ r, cls = '' }: { r: number | null | undefined; cls?: string }) {
  if (r == null || !isFinite(r)) return null;
  const p = Math.round(r * 1000) / 10;
  return (
    <span className={`${cls} ${p > 0 ? 'is-up' : p < 0 ? 'is-down' : ''}`}>
      {p > 0 ? '+' : p < 0 ? '−' : ''}
      {Math.abs(p).toFixed(1)}%
    </span>
  );
}
function Go({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="tb-btn tb-btn-text" href={href}>
      {children}
      <Icon name="chevR" size={16} />
    </Link>
  );
}

/* =====================================================================
 * 화면: 옛 대시보드와 같은 구성 · 같은 순서를 지키고 모양만 2차로 다듬는다
 *  깍두기 입력 → 자주 가는 곳 → 이번 달 매출(하루 막대 · 열두 달) → 숫자 네 칸(매장 · 발주 · 계약서 · 챙길 일)
 *  → 매장별 매출(이번 달 · 어제 순위) | 오늘 발주 현황 → 오늘 실시간 → 최근 리뷰 | 챙길 일 → 한눈에 보는 인사이트
 * ===================================================================== */
export function DashN() {
  const k = useKkData();
  const bd = useBadges();
  const acct = useAcctStats();
  const [conns, setConns] = useState<Conn[] | null>(null);
  const [xls, setXls] = useState(false);
  // POS 연결 상태 (끊긴 매장 = 매출이 안 들어오는 매장). 데이터를 새로 받을 때 같이 다시 읽는다
  useEffect(() => {
    let on = true;
    api<Conn[]>('connections')
      .then((r) => on && setConns(r ?? []))
      .catch(() => on && setConns([]));
    return () => {
      on = false;
    };
  }, [k.at]);

  const acts = <TopActs onXls={() => setXls(true)} />;
  const xlsM = xls ? <ExportModal def="dash" stores={k.stores} onClose={() => setXls(false)} /> : null;
  if (k.error && !k.at)
    return (
      <div className="tb-stack tb-dash">
        {acts}
        <TbPanel title="대시보드">
          <p className="tb-empty">
            {k.error} ·{' '}
            <button type="button" className="tb-link" onClick={k.reload}>
              다시 불러오기
            </button>
          </p>
        </TbPanel>
      </div>
    );
  if (k.loading)
    return (
      <div className="tb-stack tb-dash">
        {acts}
        <Ask />
        <SkWrap label="대시보드를 불러오는 중" className="sk-page">
          <SkKpis n={4} />
          <SkChart h={200} bars={24} />
          <SkList rows={4} />
        </SkWrap>
        {xlsM}
      </div>
    );

  const pos = posFail(conns, k.stores);
  const T = todoModel(k, bd, acct, pos);
  const O = orderModel(k);
  const F = flowModel(k);
  const M = moreModel(k);

  return (
    <div className="tb-stack tb-dash">
      {acts}
      <Ask />
      <QuickLinks hints={quickHints(F, M, O, k, acct)} />
      <FlowHero F={F} />
      <Kpis k={k} O={O} T={T} acct={acct} />
      <div className="tb-dash-2">
        <StoreSales k={k} />
        <OrderPanel k={k} O={O} />
      </div>
      <LiveBlock k={k} onReload={k.reload} />
      <div className="tb-dash-2">
        <ReviewsPanel k={k} />
        <TbPanel
          title="챙길 일"
          note={`${T.length}가지 · 급한 순서`}
          actions={
            <Link className="tb-btn" href="/approvals">
              승인함
            </Link>
          }
          className="tb-dash-todo"
        >
          <div id="dash-todo" />
          <TodoList T={T} n={5} />
        </TbPanel>
      </div>
      <Insights k={k} M={M} acct={acct} />
      {/* 휴대폰 폭: 엑셀 받기는 맨 위 대신 맨 아래에 (원본 앱과 같은 자리) */}
      <button type="button" className="tb-btn tb-dash-xls-m" onClick={() => setXls(true)}>
        <Icon name="download" size={16} />
        엑셀 다운로드
      </button>
      <p className="tb-foot">
        {k.at ? `${clock(k.at)}에 불러왔어요. ` : ''}매출은 매일 아침 POS에서 어제 것을 가져와 확정해요. 오늘 실시간은 8시부터 20분마다 들어와요. 챙길 일 숫자는 메뉴에 붙은 숫자와 같아요.
      </p>
      {xlsM}
    </div>
  );
}


/* ---------- 제목 줄 오른쪽: 브리핑 듣기 · 엑셀 ---------- */
function TopActs({ onXls }: { onXls: () => void }) {
  const router = useRouter();
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById('top-acts')), []);
  if (!el) return null;
  return createPortal(
    <>
      <button type="button" className="tb-btn tb-dash-ta-brief" onClick={() => router.push('/brief')} aria-label="브리핑 듣기">
        <Icon name="spk" size={16} />
        <span className="tb-dash-ta-t">브리핑 듣기</span>
      </button>
      <button type="button" className="tb-btn tb-dash-ta-xls" onClick={onXls} title="실시간 · 일매출 · 월매출을 엑셀(.xlsx)로 받기">
        <Icon name="download" size={16} />
        엑셀 다운로드
      </button>
    </>,
    el,
  );
}

/* ---------- 깍두기에게 물어보기 ---------- */
const CHIPS = PHASE2
  ? ['오늘 브리핑 해줘', '어제 리뷰 몇 개 달렸어?', '오늘 발주 안 한 매장 어디야?', '이번 달 미수금 얼마야?', '요즘 프랜차이즈 뉴스 있어?']
  : ['오늘 브리핑 해줘', '어제 리뷰 몇 개 달렸어?', '오늘 발주 안 한 매장 어디야?', '이번 달 매출 어때?', '요즘 프랜차이즈 뉴스 있어?'];

function Ask() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const go = (t: string) => askAi(t, router);
  return (
    <div className="tb-dash-ask">
      <div className="tb-dash-ask-f">
        <Icon name="ai" size={18} />
        <input
          className="tb-dash-ask-in"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            // 한글 조합 중의 Enter 는 글자를 마치는 것이라 보내지 않는다
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) go(q);
          }}
          placeholder="깍두기에게 물어보세요 · 예: 어제 리뷰 몇 개야?"
          aria-label="깍두기에게 물어보기"
        />
        <button type="button" className="tb-dash-ask-b" onClick={orbTap} aria-label="말로 묻기" title="말로 묻기">
          <Icon name="mic" size={18} />
        </button>
        <button type="button" className="tb-dash-ask-b is-go" onClick={() => go(q)} aria-label="보내기" title="보내기">
          <Icon name="up" size={18} />
        </button>
      </div>
      <div className="tb-dash-ask-q" role="group" aria-label="이렇게 물어볼 수 있어요">
        {CHIPS.map((c) => (
          <button key={c} type="button" onClick={() => go(c)}>
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}

/* =====================================================================
 * ① 오늘 처리할 일
 * ===================================================================== */

function TodoList({ T, n, cols }: { T: Todo[]; n: number; cols?: boolean }) {
  const [all, setAll] = useState(false);
  if (!T.length) return <p className="tb-empty">지금은 처리할 일이 없어요. 새 일이 생기면 여기에 바로 보여요.</p>;
  const shown = all ? T : T.slice(0, n);
  return (
    <>
      <ul className={`tb-ptodo tb-dash-todo-l ${cols ? 'is-2' : ''}`}>
        {shown.map((x) => (
          <li key={x.key}>
            <div>
              <span className={`tb-lv ${lvCls(x.lv)}`}>{LV_NAME[x.lv]}</span>
              <p className="t">{x.t}</p>
              <p className="d">{x.d}</p>
            </div>
            <Link href={x.go} className="tb-btn">
              {x.act}
            </Link>
          </li>
        ))}
      </ul>
      {T.length > n ? (
        <button type="button" className={`tb-more ${all ? 'is-open' : ''}`} aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? '접기' : `나머지 ${T.length - n}가지 더 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
    </>
  );
}

/* =====================================================================
 * ② 매출 흐름: 이번 달 1일~어제 · 월말 예상 · 어제 · 오늘 지금까지
 * ===================================================================== */
function FlowEmpty() {
  return (
    <TbPanel title="이번 달 매출" note="매일 아침 POS에서 어제 매출을 가져와요">
      <p className="tb-empty">이번 달 일매출이 아직 없어요</p>
    </TbPanel>
  );
}

function FlowHero({ F }: { F: FlowM }) {
  const { HS } = F;
  // 매달 1일은 이번 달 일매출이 아직 없다(어제가 지난달). 빈 칸 대신 지난달 마감 매출을 보여 준다
  const closed = !F.K && !!HS && HS.ym < F.ym;
  const K =
    F.K ??
    (closed && HS
      ? { mtd: HS.mtd, dd: 0, label: `${HS.M}월 매출 (마감)`, mom: HS.pm ? HS.mtd / HS.pm - 1 : null, yoy: null, n: HS.nSt }
      : null);
  if (!K || !HS) return <FlowEmpty />;
  const pm = (((closed ? HS.M : Number(F.ym.slice(5))) + 10) % 12) + 1;
  return (
    <TbPanel className="tb-hero tb-dash-flow">
      <div className="tb-hero-k">
        <div className="tb-dash-hk">
          <p className="tb-hero-l">{K.label}</p>
          <p className="tb-hero-v">
            <Won v={K.mtd} />
          </p>
          <p className="tb-hero-d">
            <TbDelta chip v={pct(K.mom)} />
            <span>{closed ? `${pm}월 대비` : `${pm}월 같은 기간 대비`}</span>
          </p>
        </div>
        <dl className="tb-kv">
          <div>
            <dt>작년 같은 기간</dt>
            <dd>{K.yoy != null ? <Dv r={K.yoy} cls="is-v" /> : '—'}</dd>
          </div>
          <div>
            <dt>이 속도면 월말</dt>
            <dd>{F.proj ? `약 ${won1(Math.round(F.proj / 100) * 100)}` : '—'}</dd>
          </div>
          <div>
            <dt>{HS.ydLabel} 매출</dt>
            <dd>
              {HS.lw ? <Dv r={ratio(HS.yday, HS.lw)} /> : null}
              {won1(HS.yday)}
            </dd>
          </div>
          <div>
            <dt>오늘 지금까지</dt>
            <dd>
              {F.liveV != null ? (
                <>
                  <span>{clock(F.liveAt)}</span>
                  {won1(F.liveV)}
                </>
              ) : (
                <span>8시부터 들어와요</span>
              )}
            </dd>
          </div>
        </dl>
      </div>
      <div className="tb-hero-c">
        <FlowChart F={F} h={184} title />
      </div>
    </TbPanel>
  );
}

function FlowChart({ F, h, title }: { F: FlowM; h: number; title?: boolean }) {
  const [mode, setMode] = useState<'day' | 'year'>('day');
  const [hov, setHov] = useState<number | null>(null);
  const [sel, setSel] = useState(F.cm - 1);
  const cy = Number(F.ym.slice(0, 4));
  const hb = hov != null ? F.bars[hov] : null;
  const note =
    mode === 'year'
      ? // 공용 추이 차트는 진행 중인 달을 선으로 잇지 않고 말풍선에만 보여서, 예상 금액을 머리말에 적는다
        `${cy}년 · ${F.cm}월은 지금 속도면 약 ${F.proj ? won1(Math.round(F.proj / 100) * 100) : '—'}`
      : hb
        ? `${dayName(hb.d)} · ${hb.kind === 'next' ? `예상 ${won1(F.avg)}` : hb.v ? `${won1(hb.v)}${hb.kind === 'today' ? ' (지금까지)' : ''}` : '기록 없음'}`
        : `하루 평균 ${won1(F.avg)}${F.best ? ` · 가장 높은 날 ${dayName(F.best)}` : ''}`;
  return (
    <>
      <header className="tb-sec-h tb-dash-flow-h">
        {title ? <h2>{mode === 'day' ? '하루 매출' : '달마다 매출'}</h2> : null}
        <p>{note}</p>
        <div className="tb-sec-a">
          <div className="tb-seg" role="group" aria-label="볼 기간">
            <button type="button" aria-pressed={mode === 'day'} onClick={() => setMode('day')}>
              이번 달
            </button>
            <button type="button" aria-pressed={mode === 'year'} onClick={() => setMode('year')}>
              열두 달
            </button>
          </div>
        </div>
      </header>
      {mode === 'day' ? (
        <DayBars F={F} h={h} hov={hov} setHov={setHov} />
      ) : (
        <TbTrendChart
          points={F.months}
          curName={`${cy}년`}
          prevName={`${cy - 1}년`}
          selected={sel}
          onSelect={setSel}
          format={(v) => won1(v)}
          formatAxis={(v) => `${Math.round(v / 10_000)}억`}
          delta={(i) => <TbDelta v={pct(ratio(F.months[i].cur, F.months[i].prev))} />}
          partialNote="예상"
          height={h + 64}
          smooth
        />
      )}
      <p className="tb-dash-flow-f">
        {mode === 'day' ? <Go href="/sales?tab=daily">일매출에서 날짜별로</Go> : <Go href="/sales?tab=month">월매출에서 자세히</Go>}
      </p>
    </>
  );
}

function DayBars({ F, h, hov, setHov }: { F: FlowM; h: number; hov: number | null; setHov: (i: number | null) => void }) {
  const mx = F.max * 1.08;
  const px = (v: number) => `${Math.max(2, Math.round((v / mx) * h))}px`;
  const last = F.bars.length - 1;
  return (
    <div className="tb-dash-days" onMouseLeave={() => setHov(null)}>
      <div className="tb-dash-days-b" style={{ height: h }} role="img" aria-label={`${Number(F.ym.slice(5))}월 하루 매출. 하루 평균 ${won1(F.avg)}`}>
        {F.bars.map((b, i) => (
          <span key={b.d} className={`c is-${b.kind} ${hov === i ? 'is-hov' : ''}`} onMouseEnter={() => setHov(i)}>
            <i style={{ height: b.kind === 'none' ? '2px' : px(b.kind === 'next' ? F.avg : (b.v ?? 0)) }} />
          </span>
        ))}
      </div>
      <div className="tb-dash-days-x" aria-hidden="true">
        {F.bars.map((b, i) => {
          const n = Number(b.d.slice(8));
          const on = n === 1 || n % 5 === 0 || b.kind === 'today' || i === last;
          // 좁은 화면(is-m 숨김): 1 · 10 · 20 · 30 · 오늘 · 마지막 날만, 오늘 · 마지막 날과 2일 안쪽이면 뺀다
          const pin = b.kind === 'today' || i === last;
          const far = F.bars.every((o, j) => !(o.kind === 'today' || j === last) || Math.abs(j - i) > 2);
          const onM = pin || n === 1 || (n % 10 === 0 && far);
          return (
            <span key={b.d} className={`${b.kind === 'today' ? 'is-today' : ''} ${on && !onM ? 'is-m' : ''}`}>
              {on ? n : ''}
            </span>
          );
        })}
      </div>
      <p className="tb-legend tb-dash-days-l">
        <span>
          <i className="tb-sw tb-dash-sw-done" />
          지난 날
        </span>
        <span>
          <i className="tb-sw tb-dash-sw-yd" />
          {F.HS?.ydLabel ?? '어제'}
        </span>
        {F.liveV != null ? (
          <span>
            <i className="tb-sw tb-dash-sw-today" />
            오늘 지금까지
          </span>
        ) : null}
        <span>
          <i className="tb-sw tb-dash-sw-next" />
          남은 날 (하루 평균으로 본 예상)
        </span>
      </p>
    </div>
  );
}

/* =====================================================================
 * 오늘 실시간 매출 (옛 LiveCard): 결제 완료 · 주문 중 · 객단가 · 많이 팔린 메뉴 · 매장별 · 어제 최종
 * ===================================================================== */
// 인기 메뉴는 주류 · 음료 · 추가 메뉴를 빼고 본다 (일매출 화면과 같은 기준)
const NONFOOD = /^(소주|맥주|막걸리|청하|무알콜맥주|음료|공기밥|날치알|우동사리|치즈사리|떡사리|쌈·야채·소스 추가|.*추가)$/;

function LiveBlock({ k, onReload }: { k: KkData; onReload: () => void }) {
  const [all, setAll] = useState(false);
  const L = k.ins?.live ?? null;
  const yd = addDays(today(), -1);
  const yb: Record<string, number> = {};
  k.daily
    .filter((r) => r.date === yd)
    .forEach((r) => {
      yb[r.store] = (yb[r.store] || 0) + (Number(r.amount) || 0);
    });
  const ye = Object.entries(yb).sort((a, b) => b[1] - a[1]);
  const yt = sum(ye.map((x) => x[1]));
  const refresh = (
    <button type="button" className="tb-btn" onClick={onReload}>
      <Icon name="refresh" size={16} />
      새로고침
    </button>
  );
  if (!L)
    return (
      <TbPanel
        title={
          <>
            <i className="tb-live-dot" />
            오늘 실시간 매출
          </>
        }
        note={k.insLoading ? '불러오는 중이에요' : kstHour() < 8 ? '8시부터 20분마다 POS에서 가져와요' : '데이터를 기다리는 중이에요'}
        actions={refresh}
        className="tb-dash-live"
      >
        <p className="tb-empty">
          {k.insLoading ? '실시간 매출을 불러오는 중이에요' : '아직 들어온 결제가 없어요'}
          {yt ? ` · 어제 최종 ${won1(yt)}` : ''}
        </p>
      </TbPanel>
    );
  const per = L.guests ? Math.round(L.total / L.guests / 100) * 100 : L.orders ? Math.round(L.total / L.orders / 100) * 100 : 0;
  const menus = L.menus.filter((m) => !NONFOOD.test(m.name)).slice(0, 5);
  const S = [...L.stores].sort((a, b) => b.total - a.total);
  const shown = all ? S : S.slice(0, 5);
  return (
    <TbPanel
      title={
        <>
          <i className="tb-live-dot is-on" />
          오늘 실시간 매출
        </>
      }
      note={`${clock(L.at)} 기준 · POS ${L.stores.length}곳`}
      actions={refresh}
      className="tb-dash-live"
    >
      <div className="tb-live">
        {/* 숫자 세 덩어리. 넓을 때는 위아래로, 좁을 때는 한 줄에 셋 (dash-n.css .tb-dash-lk) */}
        <div className="tb-live-k tb-dash-lk">
          <div>
            <p className="l">결제 완료</p>
            <p className="v">
              <Won v={L.total / 10_000} />
            </p>
            <p className="s">
              {fmt(L.orders)}건{L.guests ? ` · 손님 ${fmt(L.guests)}명` : ''}
            </p>
            {per ? (
              <p className="s">
                객단가 {fmt(per)}원 ({L.guests ? '손님당' : '결제당'})
              </p>
            ) : null}
          </div>
          {L.openAmount != null ? (
            <div>
              <p className="l">지금 주문 중 (아직 결제 전)</p>
              <p className="v2">{wonW(L.openAmount)}</p>
              <p className="s">
                {L.openOrders ?? 0}
                {L.tables ? ` / ${L.tables}` : ''} 테이블 사용 중
              </p>
            </div>
          ) : null}
          {yt ? (
            <div>
              <p className="l">어제 최종</p>
              <p className="v2">{won1(yt)}</p>
              <p className="s">
                {ye.length}곳 합계 · 1위 {storeShort(ye[0][0])} {won1(ye[0][1])}
              </p>
            </div>
          ) : null}
        </div>
        <div>
          <h3 className="tb-h3">지금까지 많이 팔린 메뉴</h3>
          {menus.length ? (
            <ol className="tb-top5">
              {menus.map((m, i) => (
                <li key={m.name}>
                  <span className="i">{i + 1}</span>
                  <span className="n">{m.name}</span>
                  <span className="v">{fmt(m.qty)}개</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="tb-empty">아직 팔린 메뉴가 없어요</p>
          )}
        </div>
        <div>
          <h3 className="tb-h3">
            매장별<span>결제 완료 순</span>
          </h3>
          <ul className="tb-dash-lst">
            {shown.map((x) => (
              <li
                key={x.name}
                title={`${x.name} · 결제 ${wonW(x.total)} · ${x.orders}건${x.openOrders ? ` · 주문 중 ${x.openOrders}${x.tables ? `/${x.tables}` : ''}테이블 ${wonW(x.openAmount ?? 0)}` : ''}${x.tables != null ? ` · 빈 테이블 ${Math.max(0, x.tables - (x.openOrders ?? 0))}석` : ''}`}
              >
                <span className="n">{storeShort(x.name)}</span>
                <span className="s">
                  {x.orders}건
                  {x.openOrders ? ` · 주문 중 ${x.openOrders}${x.tables ? `/${x.tables}` : ''}` : ''}
                </span>
                <span className="v">{wonW(x.total)}</span>
              </li>
            ))}
          </ul>
          {S.length > 5 ? (
            <button type="button" className="tb-btn tb-btn-text tb-dash-lst-m" aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? '접기' : `${S.length - 5}곳 더 보기`}
              <Icon name="chevD" size={16} />
            </button>
          ) : null}
        </div>
      </div>
    </TbPanel>
  );
}

/* ---------- 자주 가는 곳 (옛 빠른 메뉴 8개) ---------- */
/* 자주 가는 곳: [이름, 주소, 아이콘, 색 계열(Figma 원색)] */
const QUICK: [string, string, string, string][] = [
  ['일매출', '/sales?tab=daily', 'sales', 'vermilion'],
  ['매출 순위', '/sales?tab=rank', 'trophy', 'yellow'],
  ['메뉴 판매', '/sales?tab=menu', 'menu', 'sky'],
  ['물류 발주', '/logi', 'logi', 'teal'],
  ['네이버 리뷰', '/mkt?tab=naver', 'star', 'green'],
  ['인스타', '/mkt?tab=insta', 'insta', 'pink'],
  PHASE2 ? ['계약서', '/contract', 'contract', 'cobalt'] : ['상권 분석', '/area', 'area', 'cobalt'],
  ['AI 비서', '/ai', 'ai', 'cool'],
];
/** 자주 가는 곳에 붙일 한 줄 (지금 숫자). 없으면 빈칸 */
function quickHints(F: FlowM, M: MoreM, O: OrderM, k: KkData, acct: AcctStats | null): Record<string, string> {
  const yd = F.bars.find((b) => b.kind === 'yd')?.v;
  const RV = k.ins?.reviews;
  const IG = k.ins?.sns?.instagram;
  const top = M.menu?.items[0];
  const CS = acct?.contracts;
  return {
    일매출: yd ? `${F.HS?.ydLabel ?? '어제'} ${won1(yd)}` : '날짜별 매출',
    '매출 순위': M.share[0] ? `1위 ${storeShort(M.share[0].n)}` : '매장 줄 세우기',
    '메뉴 판매': top ? `1위 ${top.name}` : '많이 팔린 메뉴',
    '물류 발주': O.notYet.length ? `안 한 매장 ${fmt(O.notYet.length)}곳` : `오늘 ${fmt(O.n)}건`,
    '네이버 리뷰': RV ? `답글 필요 ${fmt(RV.todo30)}건` : '리뷰 · 답글',
    인스타: IG ? `팔로워 ${fmt(IG.value)}` : '게시물 · 팔로워',
    계약서: CS ? `서명 대기 ${fmt(CS.wait)}건` : '계약 진행',
    '상권 분석': '후보지 · 상권',
    'AI 비서': '무엇이든 물어보기',
  };
}
/** 자주 가는 곳: 숫자 카드 4칸 × 2줄 (dash_ql 에서 B 선택, 2026-12-19) */
function QuickLinks({ hints }: { hints: Record<string, string> }) {
  return (
    <nav className="tb-dash-go" aria-label="자주 가는 곳">
      <p className="tb-dash-go-l">자주 가는 곳</p>
      <ul>
        {QUICK.map(([l, href, ic, hue]) => (
          <li key={l}>
            <Link href={href} className={`is-${hue}`}>
              <span className="ic" aria-hidden="true">
                <Svg k={ic} s={24} />
              </span>
              <span className="tx">
                <b>{l}</b>
                {hints[l] ? <span className="h">{hints[l]}</span> : null}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* =====================================================================
 * 숫자 네 칸 (옛 KPI 카드): 운영 매장 · 오늘 물류 발주 · 계약서 · 챙길 일. 누르면 그 화면으로
 * ===================================================================== */
function Kpis({ k, O, T, acct }: { k: KkData; O: OrderM; T: Todo[]; acct: AcctStats | null }) {
  const op = openStores(k);
  const dir = op.filter((s) => s.type === 'DIRECT').length;
  const CS = acct?.contracts ?? null;
  const risk = T.filter((x) => x.lv === 'risk').length;
  /** b: 상태 표시(넓은 화면은 설명 줄 앞, 휴대폰은 이름 줄 오른쪽) · m: 휴대폰 설명 줄(보조 숫자를 여기로) */
  const items: { href: string; ic: string; l: string; v: ReactNode; s: ReactNode; b?: ReactNode; m?: ReactNode; tone?: string }[] = [
    {
      href: '/stores',
      ic: 'dash',
      l: '운영 매장',
      v: <>{op.length}<span className="tb-u">곳</span></>,
      s: `직영 ${dir} · 가맹 ${op.length - dir} · 폐업 ${k.stores.length - op.length}`,
    },
    {
      href: '/logi?tab=today',
      ic: 'logi',
      l: '오늘 물류 발주',
      v: (
        <>
          {fmt(O.n)}
          <span className="tb-u">건</span>
          {O.amt ? <em>{wonW(O.amt)}</em> : null}
        </>
      ),
      b: O.open ? <span className="tb-lv is-ok">발주 가능</span> : <span className="tb-lv">마감</span>,
      s: O.open ? `마감까지 ${hm(O.left)}` : '내일 0시부터 다시 받아요',
      m: O.open ? `${O.amt ? `${wonW(O.amt)} · ` : ''}마감까지 ${hm(O.left)}` : `${O.amt ? `${wonW(O.amt)} · ` : ''}내일 0시부터 다시 받아요`,
    },
    {
      href: '/contract',
      ic: 'contract',
      l: '계약서 서명 대기',
      v: CS ? <>{fmt(CS.wait)}<span className="tb-u">건</span></> : '—',
      s: CS ? `서명 완료 ${fmt(CS.done)} · 전체 ${fmt(CS.total)}` : '불러오는 중이에요',
      tone: CS && CS.wait ? 'warn' : '',
    },
    {
      href: '#dash-todo',
      ic: 'check',
      l: '챙길 일',
      v: <>{T.length}<span className="tb-u">가지</span></>,
      b: risk ? <span className="tb-lv is-risk">급함 {risk}</span> : undefined,
      s: risk ? '바로 볼 일이 있어요' : '급한 일은 없어요',
    },
  ];
  return (
    <ul className="tb-dash-kpi">
      {items.map((x) => (
        <li key={x.l}>
          <Link href={x.href} className={x.tone ? `is-${x.tone}` : ''}>
            <p className="l">
              <Svg k={x.ic} s={16} />
              <span className="lt">{x.l}</span>
              {x.b ? <span className="lb">{x.b}</span> : null}
            </p>
            <p className="v">{x.v}</p>
            <p className="s">
              {x.b ? <span className="sb">{x.b}</span> : null}
              <span className="st">{x.s}</span>
              <span className="sm">{x.m ?? x.s}</span>
            </p>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* =====================================================================
 * 매장별 매출 (옛 '매장별 이번 달 매출' 표 + '어제 매장 순위'): 막대로 줄 세우고 비교는 글자로
 * ===================================================================== */
const ROWS = 8;
function StoreSales({ k }: { k: KkData }) {
  const [mode, setMode] = useState<'month' | 'yday'>('month');
  const [all, setAll] = useState(false);
  const td = today(),
    ym0 = td.slice(0, 7);
  const op = openStores(k);
  const D0 = k.daily;
  const last = D0.reduce((mx, r) => (r.date > mx && r.date < td && r.date.slice(0, 7) === ym0 ? r.date : mx), '');
  const dd = last ? Number(last.slice(8)) : 0;
  const sumBy = (yy: string, upTo: number) => {
    const o: Record<string, number> = {};
    D0.forEach((r) => {
      if (r.date.slice(0, 7) === yy && Number(r.date.slice(8)) <= upTo) o[r.store] = (o[r.store] || 0) + (Number(r.amount) || 0);
    });
    return o;
  };
  // 어제(마지막 확정일) · 지난주 같은 요일
  const lastD = D0.reduce((m0, r) => (r.date > m0 && r.date < td ? r.date : m0), '');
  const dayBy = (d: string) => {
    const o: Record<string, number> = {};
    D0.forEach((r) => {
      if (r.date === d) o[r.store] = (o[r.store] || 0) + (Number(r.amount) || 0);
    });
    return o;
  };
  type Row = { id: string; n: string; direct: boolean; v: number | null; a: number | null; b: number | null; sp?: (number | null)[] };
  let rows: Row[] = [];
  let head: [string, string, string] = ['', '', ''];
  if (mode === 'month' && dd) {
    const C = sumBy(ym0, dd),
      P = sumBy(addYm(ym0, -1), dd),
      Y = sumBy(addYm(ym0, -12), dd);
    rows = op.map((s) => ({
      id: s.id,
      n: s.name,
      direct: s.type === 'DIRECT',
      v: C[s.name] || null,
      a: ratio(C[s.name], P[s.name]),
      b: ratio(C[s.name], Y[s.name]),
      sp: Array.from({ length: dd }, (_, i) => {
        const d = `${ym0}-${String(i + 1).padStart(2, '0')}`;
        const v = D0.filter((r) => r.date === d && r.store === s.name).reduce((a, r) => a + (Number(r.amount) || 0), 0);
        return v || null;
      }),
    }));
    head = [`${Number(ym0.slice(5))}월 1~${dd}일`, '지난달 대비', '작년 대비'];
  } else if (mode === 'yday' && lastD) {
    const C = dayBy(lastD),
      W = dayBy(addDays(lastD, -7));
    rows = op.map((s) => ({ id: s.id, n: s.name, direct: s.type === 'DIRECT', v: C[s.name] || null, a: ratio(C[s.name], W[s.name]), b: null }));
    head = [lastD === addDays(td, -1) ? '어제' : md(lastD), '지난주 같은 요일', ''];
  }
  rows.sort((x, y) => (y.v ?? -1) - (x.v ?? -1));
  const mx = Math.max(1, ...rows.map((r) => r.v ?? 0));
  const tot = sum(rows.map((r) => r.v ?? 0));
  const shown = all ? rows : rows.slice(0, ROWS);
  return (
    <TbPanel
      title="매장별 매출"
      note={mode === 'month' ? (dd ? `이번 달 1~${dd}일 확정 · 같은 날짜끼리 비교` : '이번 달 기록 없음') : lastD ? `${dayName(lastD)} 확정 · 매출 순` : '기록 없음'}
      actions={
        <div className="tb-seg" role="group" aria-label="볼 기간">
          <button type="button" aria-pressed={mode === 'month'} onClick={() => setMode('month')}>
            이번 달
          </button>
          <button type="button" aria-pressed={mode === 'yday'} onClick={() => setMode('yday')}>
            어제 순위
          </button>
        </div>
      }
      className="tb-dash-ss"
    >
      {rows.length ? (
        <>
          <div className={`tb-dash-ss-h ${mode === 'yday' ? 'is-yd' : ''}`}>
            <span>매장</span>
            <span className="r">{head[0]}</span>
            <span className="r">{head[1]}</span>
            {mode === 'month' ? <span className="r">{head[2]}</span> : null}
            {mode === 'month' ? <span className="r">하루 흐름</span> : null}
          </div>
          <ol className={`tb-dash-ss-l ${mode === 'yday' ? 'is-yd' : ''}`}>
            {shown.map((r, i) => (
              <li key={r.id}>
                <span className="i">{r.v ? i + 1 : ''}</span>
                <span className="n">
                  <b title={r.n}>{storeShort(r.n)}</b>
                  {r.direct ? <em>직영</em> : null}
                </span>
                <span className="sbar" aria-hidden="true">
                  <i style={{ width: `${((r.v ?? 0) / mx) * 100}%` }} />
                </span>
                <span className="v">{r.v ? won1(r.v) : <em>POS 연동 전</em>}</span>
                <span className="d">{r.v ? <Dv r={r.a} /> : null}</span>
                {mode === 'month' ? <span className="d">{r.v ? <Dv r={r.b} /> : null}</span> : null}
                {mode === 'month' ? <span className="sp">{r.v && r.sp ? <TbSpark values={r.sp} label={`${r.n} 하루 매출`} /> : null}</span> : null}
              </li>
            ))}
          </ol>
          <div className="tb-dash-ss-f">
            <p>
              합계 <b>{won1(tot)}</b>
            </p>
            <Go href={mode === 'month' ? '/sales?tab=rank' : '/sales?tab=daily'}>{mode === 'month' ? '매출 순위' : '일매출'}</Go>
          </div>
          {rows.length > ROWS ? (
            <button type="button" className={`tb-more ${all ? 'is-open' : ''}`} aria-expanded={all} onClick={() => setAll((v) => !v)}>
              {all ? '접기' : `${rows.length - ROWS}곳 더 보기`}
              <Icon name="chevD" size={16} />
            </button>
          ) : null}
        </>
      ) : (
        <p className="tb-empty">{mode === 'month' ? '이번 달 일매출이 아직 없어요' : '어제 매출이 아직 없어요'}</p>
      )}
    </TbPanel>
  );
}

/* =====================================================================
 * 오늘 발주 현황 (옛 카드): 몇 곳이 했나 · 매장마다 상태와 금액. 마감 전에는 안 한 매장을 위로
 * ===================================================================== */
function OrderPanel({ k, O }: { k: KkData; O: OrderM }) {
  const [all, setAll] = useState(false);
  const live = openStores(k).filter((s) => s.status !== 'PREPARING');
  const done = live.length - O.notYet.length;
  const rows = live
    .map((s) => ({ s, o: O.by.get(s.id) ?? null }))
    .sort((a, b) => (O.open ? Number(!!a.o) - Number(!!b.o) : Number(!!b.o) - Number(!!a.o)) || (b.o?.amt ?? 0) - (a.o?.amt ?? 0));
  const shown = all ? rows : rows.slice(0, ROWS);
  return (
    <TbPanel
      title="오늘 발주 현황"
      note={O.open ? `오후 3시 마감 · ${hm(O.left)} 남음` : '오늘 발주는 마감했어요 · 배송은 내일'}
      actions={
        <Link className="tb-btn" href="/logi?tab=today">
          발주 관리
        </Link>
      }
      className="tb-dash-or"
    >
      <div className="tb-dash-or-k">
        <p>
          <b>{done}</b>
          <span>/ {live.length}곳 발주</span>
        </p>
        <p className="a">{O.amt ? wonW(O.amt) : '0원'}</p>
      </div>
      <div className="tb-dash-or-bar" role="img" aria-label={`${live.length}곳 가운데 ${done}곳 발주`}>
        <i style={{ width: `${live.length ? (done / live.length) * 100 : 0}%` }} />
      </div>
      <p className="tb-dash-or-n">
        {O.notYet.length ? `아직 안 한 매장 ${O.notYet.length}곳` : '모든 매장이 발주했어요'}
        {O.wait ? ` · 본사 확인 전 ${O.wait}건` : ''}
      </p>
      <ul className="tb-dash-or-l">
        {shown.map(({ s, o }) => (
          <li key={s.id} className={o ? '' : 'is-no'}>
            <span className="n" title={s.name}>
              {storeShort(s.name)}
              {s.type === 'DIRECT' ? <em>직영</em> : null}
            </span>
            {o ? (
              <>
                <span className={`tb-lv ${o.st.includes('SUBMITTED') ? 'is-warn' : 'is-ok'}`}>{[...new Set(o.st)].map((x) => ORDER_KO[x as OrderRow['status']]).join(' · ')}</span>
                <span className="v">{wonW(o.amt)}</span>
              </>
            ) : (
              <>
                <span className="tb-lv">{O.open ? '아직' : '안 함'}</span>
                <span className="v">—</span>
              </>
            )}
          </li>
        ))}
      </ul>
      {rows.length > ROWS ? (
        <button type="button" className={`tb-more ${all ? 'is-open' : ''}`} aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? '접기' : `${rows.length - ROWS}곳 더 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
    </TbPanel>
  );
}

/* =====================================================================
 * 최근 리뷰 (옛 첫 화면 리뷰 줄): 네이버 플레이스 최근 6개. 부정은 빨간 이름표
 * ===================================================================== */
function ReviewsPanel({ k }: { k: KkData }) {
  const R = k.ins?.reviews;
  const rec = R?.recent.slice(0, 6) ?? [];
  return (
    <TbPanel
      title="최근 리뷰"
      note={R ? `어제 새 리뷰 ${fmt(R.yesterday)}건 · 최근 7일 ${fmt(R.d7.n)}건` : k.insLoading ? '불러오는 중이에요' : '불러오지 못했어요'}
      actions={
        <Link className="tb-btn" href="/mkt/reply">
          댓글 관리
        </Link>
      }
      className="tb-dash-rv"
    >
      {!R && k.insLoading ? (
        <SkList rows={3} title={false} card={false} />
      ) : rec.length ? (
        <ul className="tb-dash-rvl">
          {rec.map((r) => (
            <li key={r.id}>
              <Link href="/mkt/reply" className={r.s === 'neg' ? 'is-neg' : ''}>
                <p className="h">
                  <b>{storeShort(r.store)}</b>
                  {r.rating != null ? <span className="st">별 {r.rating}</span> : null}
                  {r.s === 'neg' ? <span className="tb-lv is-risk">부정</span> : null}
                  <span className="dt">{md(r.at.slice(0, 10))}</span>
                </p>
                <p className="b">{r.body || '(사진 · 키워드 리뷰)'}</p>
                <p className="f">
                  {r.author ?? '익명'}
                  <span className={r.replied ? '' : 'is-no'}>{r.replied ? '답글 완료' : '답글 전'}</span>
                </p>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">{R ? '아직 모은 리뷰가 없어요' : '리뷰를 불러오지 못했어요. 새로고침해 주세요.'}</p>
      )}
    </TbPanel>
  );
}

/* =====================================================================
 * 한눈에 보는 인사이트 (옛 dashExtra 를 그대로): 도넛 셋 · 마케팅 넷 · 작년 비교 막대 · 메뉴 TOP 5 · 히트맵
 * ===================================================================== */
type Part = { key: string; n: string; v: number; cls: string };
/** 도넛: 조각 끝을 둥글게 말고 조각 사이를 4px 띄운다. 가운데 큰 숫자 하나 */
function Donut({ parts, label, center, sub }: { parts: Part[]; label: string; center: ReactNode; sub: string }) {
  const S = 128,
    W = 14,
    r = (S - W) / 2,
    C = 2 * Math.PI * r;
  const tot = sum(parts.map((p) => p.v));
  const has = parts.filter((p) => p.v > 0);
  // 둥근 끝은 선 양쪽으로 W/2 씩 튀어나오므로, 그만큼 줄여 그리고 시작점을 W/2 + 틈/2 만큼 민다
  const gap = has.length > 1 ? 4 : 0;
  const cap = has.length > 1 ? W : 0;
  let acc = 0;
  return (
    <div className="tb-dash-dn" role="img" aria-label={`${label}: ${has.map((p) => `${p.n} ${Math.round((p.v / (tot || 1)) * 100)}%`).join(', ')}`}>
      <svg viewBox={`0 0 ${S} ${S}`} width={S} height={S} aria-hidden="true">
        {/* 바탕 고리는 값이 없을 때만 (있으면 '나머지' 회색 조각과 섞인다) */}
        {!tot ? <circle cx={S / 2} cy={S / 2} r={r} className="bg" strokeWidth={W} fill="none" /> : null}
        {tot
          ? has.map((p) => {
              const len = (p.v / tot) * C;
              const el = (
                <circle
                  key={p.key}
                  cx={S / 2}
                  cy={S / 2}
                  r={r}
                  fill="none"
                  strokeWidth={W}
                  strokeLinecap={has.length > 1 ? 'round' : 'butt'}
                  className={p.cls}
                  strokeDasharray={`${Math.max(0.001, len - gap - cap)} ${C}`}
                  strokeDashoffset={-(acc + (gap + cap) / 2)}
                  transform={`rotate(-90 ${S / 2} ${S / 2})`}
                />
              );
              acc += len;
              return el;
            })
          : null}
      </svg>
      <p className="c">
        <b>{center}</b>
        <span>{sub}</span>
      </p>
    </div>
  );
}
function PartList({ parts, fmtV }: { parts: Part[]; fmtV: (v: number) => string }) {
  const tot = sum(parts.map((p) => p.v)) || 1;
  return (
    <ul className="tb-dash-pl">
      {parts.map((p) => (
        <li key={p.key}>
          <i className={p.cls} />
          <span className="n">{p.n}</span>
          <span className="p">{Math.round((p.v / tot) * 100)}%</span>
          <span className="v">{fmtV(p.v)}</span>
        </li>
      ))}
    </ul>
  );
}

function Insights({ k, M, acct }: { k: KkData; M: MoreM; acct: AcctStats | null }) {
  const [yoAll, setYoAll] = useState(false);
  const RY = PHASE2 ? (acct?.royalty ?? null) : null;
  const RV = k.ins?.reviews;
  const SN = k.ins?.sns;
  // 1. 매장별 비중: 위 5곳 + 나머지
  const sp: Part[] = M.share.slice(0, 5).map((p, i) => ({ key: p.n, n: storeShort(p.n), v: p.v, cls: `s${i + 1}` }));
  const rest = sum(M.share.slice(5).map((p) => p.v));
  if (rest) sp.push({ key: 'rest', n: `나머지 ${M.share.length - 5}곳`, v: rest, cls: 'sx' });
  // 2. 직영 · 가맹
  const p2: Part[] = [
    { key: 'd', n: '직영', v: M.dv, cls: 'pa' },
    { key: 'f', n: '가맹', v: M.fv, cls: 'pb' },
  ];
  // 3. 리뷰 반응 (30일)
  const p3: Part[] = [
    { key: 'pos', n: '긍정', v: RV?.d30.pos ?? 0, cls: 'ok' },
    { key: 'neu', n: '중립', v: RV?.d30.neu ?? 0, cls: 'neu' },
    { key: 'neg', n: '부정', v: RV?.d30.neg ?? 0, cls: 'risk' },
  ];
  const sns: [string, { value: number; d7: number | null; n: number } | null | undefined, string, string, string][] = [
    ['네이버 방문자 리뷰', SN?.naverReviews, '건', '/mkt?tab=naver', `${SN?.naverReviews?.n ?? 0}곳 합계`],
    ['인스타 팔로워', SN?.instagram, '명', '/mkt?tab=insta', `본사 + 매장 계정 ${SN?.instagram?.n ?? 0}개`],
    ['스레드 팔로워', SN?.threads, '명', '/mkt?tab=threads', SN?.threadsViews ? `최근 게시물 조회 ${fmt(SN.threadsViews.value)}` : '조회 수집 전'],
    ['카카오톡 친구', SN?.kakao, '명', '/mkt?tab=kakao', `매장 채널 ${SN?.kakao?.n ?? 0}개`],
  ];
  // 4. 매장별 올해 · 작년 같은 기간
  const yo = [...M.up, ...M.down].sort((a, b) => (b.c ?? 0) - (a.c ?? 0));
  const ymx = Math.max(1, ...yo.map((r) => Math.max(r.c ?? 0, r.p ?? 0)));
  // 5. 메뉴 TOP 5
  const menu = M.menu?.items.slice(0, 5) ?? [];
  const mmx = menu[0]?.qty || 1;
  // 6. 매장 × 최근 12개월 작년 대비
  const sym = lastSalesYm(k);
  const months = Array.from({ length: 12 }, (_, j) => addYm(sym, j - 11));
  const op = openStores(k);
  const fr = M.dv + M.fv ? Math.round((M.fv / (M.dv + M.fv)) * 100) : 0;
  return (
    <section className="tb-dash-in" aria-labelledby="dash-in-h">
      <header className="tb-dash-in-h">
        <h2 id="dash-in-h">한눈에 보는 인사이트</h2>
        <p>{M.lbl} 기준 · 자세한 분석은 매출 화면에서</p>
      </header>
      <div className="tb-dash-3">
        <TbPanel title="매장별 매출 비중" note={M.lbl} className="tb-dash-dp">
          {M.tot ? (
            <>
              <Donut parts={sp} label="매장별 매출 비중" center={`${fmt(Math.round(M.tot / 1000) / 10, 1)}억`} sub="브랜드 합계" />
              <PartList parts={sp} fmtV={won1} />
            </>
          ) : (
            <p className="tb-empty">이번 달 매출 기록이 없어요</p>
          )}
        </TbPanel>
        <TbPanel title="직영 · 가맹 구성" note={M.lbl} className="tb-dash-dp">
          {M.dv + M.fv ? (
            <>
              <Donut parts={p2} label="직영 가맹 구성" center={`${fr}%`} sub="가맹 비중" />
              <PartList parts={p2} fmtV={won1} />
            </>
          ) : (
            <p className="tb-empty">이번 달 매출 기록이 없어요</p>
          )}
          {PHASE2 ? (
            <Link className="tb-dash-dp-f" href="/acct?tab=royset">
              <span>{RY ? Number(RY.ym.slice(5)) : Number(M.lbl.split('월')[0])}월분 로열티</span>
              <b>{RY ? wonW(RY.amount) : '—'}</b>
            </Link>
          ) : null}
        </TbPanel>
        <TbPanel title="리뷰 반응" note="최근 30일" className="tb-dash-dp">
          {RV ? (
            <>
              <Donut parts={p3} label="리뷰 반응" center={fmt(RV.d30.n)} sub="새 리뷰" />
              <PartList parts={p3} fmtV={(v) => `${fmt(v)}건`} />
            </>
          ) : (
            <p className="tb-empty">{k.insLoading ? '불러오는 중이에요' : '리뷰를 불러오지 못했어요'}</p>
          )}
          <Link className="tb-dash-dp-f" href="/mkt/reply">
            <span>답글 필요</span>
            <b className={RV?.todo30 ? 'is-down' : ''}>{RV ? `${fmt(RV.todo30)}건` : '—'}</b>
          </Link>
        </TbPanel>
      </div>
      <ul className="tb-dash-sns is-4">
        {sns.map(([l, x, u, href, base]) => (
          <li key={l}>
            <Link href={href}>
              <p className="l">{l}</p>
              <p className="v">{x ? fmt(x.value) : '—'}</p>
              <p className="s">
                {x && x.d7 != null ? (
                  <span className={x.d7 > 0 ? 'is-up' : x.d7 < 0 ? 'is-down' : ''}>
                    7일 {x.d7 >= 0 ? '+' : '−'}
                    {fmt(Math.abs(x.d7))}
                    {u}
                  </span>
                ) : (
                  <span>{x ? '7일 증가 쌓이는 중' : '아직 수집 전'}</span>
                )}
                {' · '}
                {base}
              </p>
            </Link>
          </li>
        ))}
      </ul>
      <div className="tb-dash-2 is-b">
        <TbPanel
          title="매장별 매출 · 작년 같은 기간"
          note={M.lbl}
          actions={
            <p className="tb-legend">
              <span>
                <i className="tb-sw tb-dash-sw-cur" />
                올해
              </span>
              <span>
                <i className="tb-sw tb-dash-sw-prv" />
                작년
              </span>
            </p>
          }
          className="tb-dash-yo"
        >
          {yo.length ? (
            <ul className="tb-dash-gb">
              {(yoAll ? yo : yo.slice(0, ROWS)).map((r) => (
                <li key={r.n}>
                  <span className="n">{storeShort(r.n)}</span>
                  <span className="gbar" aria-hidden="true">
                    <i className="cur" style={{ width: `${((r.c ?? 0) / ymx) * 100}%` }} />
                    <i className="prv" style={{ width: `${((r.p ?? 0) / ymx) * 100}%` }} />
                  </span>
                  <span className="v">{won1(r.c ?? 0)}</span>
                  <span className="d">
                    <Dv r={ratio(r.c, r.p)} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tb-empty">작년 같은 기간과 비교할 기록이 없어요</p>
          )}
          {yo.length > ROWS ? (
            <button type="button" className={`tb-more ${yoAll ? 'is-open' : ''}`} aria-expanded={yoAll} onClick={() => setYoAll((v) => !v)}>
              {yoAll ? '접기' : `${yo.length - ROWS}곳 더 보기`}
              <Icon name="chevD" size={16} />
            </button>
          ) : null}
        </TbPanel>
        <TbPanel title="잘 팔리는 메뉴 TOP 5" note={M.menu ? `${Number(M.menu.month.slice(5))}월${M.menu.month === ymNow() ? ' (진행 중)' : ''} · 수량 순` : ''} actions={<Go href="/sales?tab=menu">메뉴 판매</Go>} className="tb-dash-mt">
          {menu.length ? (
            <ol className="tb-dash-gb is-menu">
              {menu.map((x, i) => (
                <li key={x.name}>
                  <span className="n">
                    <em>{i + 1}</em>
                    {x.name}
                  </span>
                  <span className="gbar" aria-hidden="true">
                    <i className="cur" style={{ width: `${(x.qty / mmx) * 100}%` }} />
                  </span>
                  <span className="v">{fmt(x.qty)}개</span>
                  <span className="d">{wonW(x.amount)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="tb-empty">POS 메뉴 판매 기록이 아직 없어요</p>
          )}
        </TbPanel>
      </div>
      <TbPanel title="매장별 작년 대비" note="최근 12개월 · 같은 달끼리 · 초록은 오름, 빨강은 내림" actions={<Go href="/sales?tab=month">월매출</Go>} className="tb-dash-hm">
        {/* 좁은 화면에서 열두 달 칸만 덩어리 안에서 옆으로 밀어 본다 (dash-n.css .tb-dash-hm-s) */}
        <div className="tb-dash-hm-s">
        <div className="tb-dash-hm-g" style={{ gridTemplateColumns: `minmax(96px, 1.4fr) repeat(12, minmax(0, 1fr))` }}>
          <span className="h" />
          {months.map((x) => (
            <span key={x} className="h">
              {Number(x.slice(5))}월
            </span>
          ))}
          {op.map((s) => (
            <Fragment key={s.id}>
              <span className="n">{storeShort(s.name)}</span>
              {months.map((x) => {
                const c = salesOf(k, s.name, x),
                  p = salesOf(k, s.name, addYm(x, -12));
                const d = c != null && p ? Math.round((c / p - 1) * 100) : null;
                const cls = d == null ? 'is-na' : d >= 10 ? 'is-up2' : d > 0 ? 'is-up' : d <= -10 ? 'is-down2' : d < 0 ? 'is-down' : '';
                return (
                  <span key={x} className={`c ${cls}`} title={`${s.name} ${Number(x.slice(5))}월 ${c != null ? won1(c) : '기록 없음'} / 작년 ${p ? won1(p) : '기록 없음'}`}>
                    {d == null ? '·' : d === 0 ? '0' : `${d > 0 ? '+' : '−'}${Math.abs(d)}`}
                  </span>
                );
              })}
            </Fragment>
          ))}
        </div>
        </div>
      </TbPanel>
    </section>
  );
}
