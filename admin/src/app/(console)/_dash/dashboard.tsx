'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  addDays,
  addYm,
  daysBetween,
  dimOf,
  dLabel,
  DXP,
  donutSVG,
  dxLegend,
  eok,
  fmt,
  greeting,
  heatColor,
  kstHour,
  lineChart,
  man,
  pctS,
  spark,
  sum,
  today,
  won,
  ymNow,
  type Part,
  type Series,
} from './kk';
import {
  brandSales,
  heroSales,
  lastSalesYm,
  mtdKpi,
  okOrder,
  openStores,
  ORDER_KO,
  salesOf,
  type KkData,
  type StoreRow,
} from './data';
import { askAi, Delta, goHref, Html, Pc, Svg } from './ui';
import { PHASE2, menuOn } from '@/lib/phase';
import { SkList } from '@the-besir/ui';
import { orbTap } from '@/components/wake';
import { honorific } from '@/components/profile-menu';
import { useMe } from '@the-besir/web/client';
import { acctStats, useAcctStats } from './acct-stats';

const typeTag = (t: StoreRow['type']) => (t === 'DIRECT' ? <span className="tag blu">직영</span> : <span className="tag">가맹</span>);
const statusTag = (s: StoreRow['status']) =>
  s === 'OPEN' ? (
    <span className="tag grn">
      <span className="d" />
      운영
    </span>
  ) : s === 'CLOSED' ? (
    <span className="tag">폐업</span>
  ) : (
    <span className="tag yel">{s === 'PREPARING' ? '오픈 준비' : '확인필요'}</span>
  );

/** 발주 마감(오후 3시)까지 남은 시간 */
function remain() {
  const ms = new Date(today() + 'T15:00:00+09:00').getTime() - Date.now();
  if (ms <= 0) return '0분';
  const hh = Math.floor(ms / 3600000),
    mm = Math.floor((ms % 3600000) / 60000);
  return (hh ? hh + '시간 ' : '') + mm + '분';
}

// ───────────────────────── 1. 홈 첫 화면 (dashTopM)

const QUICK: [string, string, string, string][] = [
  ['일매출', goHref('sales', 'daily'), 'sales', 'c1'],
  ['매출 순위', goHref('sales', 'rank'), 'trophy', 'c2'],
  ['메뉴 판매', goHref('sales', 'menu'), 'menu', 'c3'],
  ['물류 발주', goHref('logi'), 'logi', 'c4'],
  ['네이버 리뷰', goHref('mkt', 'naver'), 'star', 'c5'],
  ['인스타', goHref('mkt', 'insta'), 'insta', 'c6'],
  PHASE2 ? ['계약서', goHref('contract'), 'contract', 'c7'] : ['상권 분석', goHref('area'), 'area', 'c7'],
  ['AI 비서', goHref('ai'), 'ai', 'c8'],
];

export function DashTopM({ k }: { k: KkData }) {
  const { me } = useMe();
  const router = useRouter();
  const td = today(),
    ym = td.slice(0, 7);
  const K = mtdKpi(k);
  // 이번 달 날짜별 막대
  const dayT: Record<string, number> = {};
  k.daily.forEach((r) => {
    if (r.date.slice(0, 7) === ym && r.date < td) dayT[r.date] = (dayT[r.date] || 0) + (Number(r.amount) || 0);
  });
  const dim = dimOf(ym);
  const vals = Array.from({ length: dim }, (_, i) => dayT[ym + '-' + String(i + 1).padStart(2, '0')] || 0);
  const mx = Math.max(1, ...vals);
  const lastI = vals.reduce((a, v, i) => (v ? i : a), -1);
  const proj = K && K.mtd ? Math.round((K.mtd / (K.dd || 1)) * dim) : null;
  // 어제 매장 순위
  const lastD = k.daily.reduce((m0, r) => (r.date > m0 && r.date < td ? r.date : m0), '');
  const by: Record<string, number> = {},
    lw: Record<string, number> = {};
  k.daily.forEach((r) => {
    if (r.date === lastD) by[r.store] = (by[r.store] || 0) + (Number(r.amount) || 0);
    if (lastD && r.date === addDays(lastD, -7)) lw[r.store] = (lw[r.store] || 0) + (Number(r.amount) || 0);
  });
  const rk = Object.entries(by)
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1]);
  const dl = lastD ? (lastD === addDays(td, -1) ? '어제' : Number(lastD.slice(5, 7)) + '/' + Number(lastD.slice(8))) : '';

  return (
    <div className="m2">
      <div className="m2-head">
        <div>
          <div className="m2-hi">
            {greeting()}, {me ? honorific(me.user) : '대표님'} · {dLabel(td)}
          </div>
          <div className="m2-title">안성깍두기 본사</div>
        </div>
        <div className="m2-acts">
          {/* 화면 모드는 프로필 메뉴에, 깍두기 상담은 아래 검색창에 있어 여기서는 브리핑 듣기만 둔다 */}
          <button className="themebtn" title="브리핑 듣기" aria-label="브리핑 듣기" onClick={() => router.push('/brief')}>
            <Svg k="spk" s={17} />
          </button>
        </div>
      </div>
      <div className="m2-search">
        <input
          id="cmd_dash"
          placeholder="깍두기에게 물어보세요"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) askAi(e.currentTarget.value, router);
          }}
        />
        <button title="말하기" aria-label="말하기" onClick={orbTap}>
          <Svg k="mic" s={20} />
        </button>
      </div>
      <div className="m2-row">
        <div className="m2-quick">
          {QUICK.map(([l, href, ic, c]) => (
            <button key={l} onClick={() => router.push(href)}>
              <span className={`m2-qi ${c}`}>
                <Svg k={ic} s={22} />
              </span>
              {l}
            </button>
          ))}
        </div>
        {K ? (
          <div className="m2-hero" onClick={() => router.push(goHref('sales', 'daily'))}>
            <div className="m2-l">{K.label}</div>
            <div className="m2-big">
              {man(Math.round(K.mtd))}
              <span>원</span>
            </div>
            <div className="m2-cmp">
              <span>
                지난달 같은 기간 <Pc v={K.mom} />
              </span>
              <span>
                작년 같은 기간 <Pc v={K.yoy} />
              </span>
            </div>
            <div className="m2-bars">
              {vals.map((v, i) => (
                <i key={i} className={i === lastI ? 'on' : v ? '' : 'e'} style={{ height: Math.max(3, Math.round((v / mx) * 44)) }} />
              ))}
            </div>
            <div className="m2-foot">
              <span>{proj ? '이 속도면 월말 약 ' + man(Math.round(proj / 100) * 100) : ''}</span>
              <span className="m2-more">
                일매출 <Svg k="chev" s={14} />
              </span>
            </div>
          </div>
        ) : null}
      </div>
      <div className="m2-row2">
        <div>
          {rk.length ? (
            <>
              <div className="m2-sec">
                <b>{dl} 매장 순위</b>
                <a onClick={() => router.push(goHref('sales', 'rank'))}>
                  전체보기 <Svg k="chev" s={13} />
                </a>
              </div>
              <div className="m2-car">
                {rk.map(([n, v], i) => (
                  <div key={n} className="m2-st" onClick={() => router.push(goHref('sales', 'daily'))}>
                    <div className={`m2-rk r${Math.min(i + 1, 4)}`}>{i + 1}</div>
                    <div className="m2-sn">{n}</div>
                    <div className="m2-sv">{man(Math.round(v * 10) / 10)}</div>
                    <div className="m2-sc">
                      {lw[n] ? (
                        <>
                          지난주보다 <Pc v={v / lw[n] - 1} />
                        </>
                      ) : (
                        <span className="mut">비교 없음</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </div>
        <div>
          {/* 최근 리뷰: 네이버 플레이스 최근 8개 (부정은 빨간 테두리) */}
          <div className="m2-sec">
            <b>최근 리뷰</b>
            <a onClick={() => router.push(goHref('mkt', 'naver'))}>
              전체보기 <Svg k="chev" s={13} />
            </a>
          </div>
          {k.ins?.reviews.recent.length ? (
            <div className="m2-car">
              {k.ins.reviews.recent.map((r) => (
                <div key={r.id} className={`m2-rv${r.s === 'neg' ? ' neg' : ''}`} onClick={() => router.push(goHref('mkt', 'reply'))}>
                  <div className="m2-rvh">
                    <b>{r.store}</b>
                    {r.rating != null ? <span className="m2-star">★ {r.rating}</span> : r.s === 'neg' ? <span className="tag red">부정</span> : null}
                  </div>
                  <div className="m2-rvt">{r.body || '(사진 · 키워드 리뷰)'}</div>
                  <div className="m2-rvd">
                    {Number(r.at.slice(5, 7))}/{Number(r.at.slice(8))}
                    {r.author ? ' · ' + r.author : ''}
                    {r.replied ? ' · 답글 완료' : ''}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            k.insLoading && !k.ins ? (
              <SkList rows={3} title={false} card={false} />
            ) : (
              <div className="empty">{k.ins ? '아직 모은 리뷰가 없어요' : '리뷰를 불러오지 못했어요'}</div>
            )
          )}
        </div>
      </div>
      <div className="m2-sec">
        <b>오늘 현황</b>
      </div>
    </div>
  );
}

// ───────────────────────── 2. 오늘 실시간 매출 (liveCard): 결제 완료 · 주문 중 · 객단가 · 많이 팔린 메뉴 · 매장별, 어제 최종

const NONFOOD = /^(소주|맥주|막걸리|청하|무알콜맥주|음료|공기밥|날치알|우동사리|치즈사리|떡사리|쌈·야채·소스 추가|.*추가)$/;

export function LiveCard({ k, onReload }: { k: KkData; onReload: () => void }) {
  const yd0 = addDays(today(), -1);
  const yb: Record<string, number> = {};
  k.daily
    .filter((r) => r.date === yd0)
    .forEach((r) => {
      yb[r.store] = (yb[r.store] || 0) + (Number(r.amount) || 0);
    });
  const ye = Object.entries(yb).sort((a, b) => b[1] - a[1]);
  const yt = ye.reduce((a, b) => a + b[1], 0);
  const L = k.ins?.live;
  const man = (v: number) => fmt(Math.round(v / 1000) / 10, 1);
  // 객단가: 손님 수가 있으면 손님당, 없으면 결제당 (100원 단위)
  const per = L ? (L.guests ? Math.round(L.total / L.guests / 100) * 100 : L.orders ? Math.round(L.total / L.orders / 100) * 100 : 0) : 0;
  // 인기 메뉴는 주류 · 음료 · 추가 메뉴를 빼고 (일매출 화면과 같은 기준)
  const menus = (L?.menus ?? []).filter((m) => !NONFOOD.test(m.name));
  const at = L ? new Date(L.at).toLocaleTimeString('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', minute: '2-digit' }) : '';
  return (
    <div className="card live-c" style={{ marginBottom: 16 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="live-dot" />
        <b>오늘 실시간 매출</b>
        <span className="xs mut">{L ? at + ' 기준 · ' + L.stores.length + '곳' : kstHour() < 8 ? '8시부터 20분마다 POS에서 가져와요' : '데이터를 기다리는 중이에요'}</span>
        <span className="grow" />
        <button className="btn sm ghost" onClick={onReload}>
          새로고침
        </button>
      </div>
      {L ? (
        <div style={{ marginTop: 8 }}>
          <div className="row wrap" style={{ gap: 18, alignItems: 'flex-end' }}>
            <div>
              <div className="xs mut">결제 완료</div>
              <b style={{ fontSize: 22 }}>{man(L.total)}만</b>{' '}
              <span className="sm mut">
                {L.orders}건{L.guests ? ` · 손님 ${L.guests}명` : ''}
              </span>
            </div>
            {L.openAmount != null && (
              <div>
                <div className="xs mut">지금 주문 중 (미결제)</div>
                <b style={{ fontSize: 18 }}>{man(L.openAmount)}만</b>{' '}
                <span className="sm mut">
                  {L.openOrders ?? 0}
                  {L.tables ? ` / ${L.tables}` : ''} 테이블 사용 중
                </span>
              </div>
            )}
            {per ? (
              <div>
                <div className="xs mut">객단가 ({L.guests ? '손님당' : '결제당'})</div>
                <b style={{ fontSize: 18 }}>{fmt(per)}원</b>
              </div>
            ) : null}
          </div>
          {menus.length ? (
            <div className="sm" style={{ marginTop: 8 }}>
              <span className="mut">많이 팔린 메뉴</span>{' '}
              {menus
                .slice(0, 4)
                .map((m) => `${m.name} ${m.qty}개`)
                .join(' · ')}
            </div>
          ) : null}
          <div style={{ marginTop: 8, display: 'grid', gap: 3 }}>
            {L.stores.map((x) => (
              <div key={x.name} className="row sm" style={{ gap: 8 }}>
                <span style={{ minWidth: 96 }}>{x.name}</span>
                <b>{man(x.total)}만</b>
                <span className="xs mut grow">
                  {x.orders}건
                  {x.openOrders
                    ? ` · 주문 중 ${x.openOrders}${x.tables ? '/' + x.tables : ''}테이블 ${man(x.openAmount ?? 0)}만`
                    : ''}
                  {x.tables != null ? ` · 빈 테이블 ${Math.max(0, x.tables - (x.openOrders ?? 0))}석` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {yt ? (
        <div className="sm" style={{ marginTop: 8 }}>
          어제 최종 <b>{fmt(Math.round(yt * 10) / 10, 1)}만</b>{' '}
          <span className="xs mut">
            · {ye
              .slice(0, 3)
              .map(([n, v]) => n.replace(/점$/, '') + ' ' + fmt(Math.round(v * 10) / 10, 1) + '만')
              .join(' · ')}
            {ye.length > 3 ? ' 외 ' + (ye.length - 3) + '곳' : ''}
          </span>
        </div>
      ) : null}
    </div>
  );
}

// ───────────────────────── 3. 챙길 일 (alertsList)

interface Alert {
  c: string;
  t: string;
  s: string;
  go: string;
  /** 매장 하나에 대한 일이면 그 매장 이름 (브리핑 '챙길 매장' 수) */
  store?: string;
}
export function alertsList(k: KkData): Alert[] {
  const A: Alert[] = [];
  const td = today();
  const ym = lastSalesYm(k);
  openStores(k).forEach((s) => {
    const cur = salesOf(k, s.name, ym),
      prev = salesOf(k, s.name, addYm(ym, -12));
    if (cur != null && prev) {
      const p = cur / prev - 1;
      if (p <= -0.2)
        A.push({ c: 'red', t: `${s.name} 매출 전년비 ${pctS(p)}`, s: `${Number(ym.slice(5))}월 ${man(cur)} (작년 ${man(prev)})`, go: goHref('sales', 'month'), store: s.name });
    }
    if (s.contractEnd) {
      const d = daysBetween(td, s.contractEnd);
      if (d <= 90) A.push({ c: d < 0 ? 'red' : 'yel', t: `${s.name} 가맹계약 ${d < 0 ? '만료됨' : '만료 D-' + d}`, s: s.contractEnd, go: menuOn('contract') ? goHref('contract') : goHref('stores'), store: s.name });
    }
  });
  const noRoy = openStores(k).filter((s) => s.type === 'FRANCHISE' && (!s.royaltyType || s.royaltyType === 'NONE')).length;
  const RY = PHASE2 ? acctStats()?.royalty : null;
  if (RY && RY.amount > 0 && RY.issued < RY.due)
    A.push({ c: 'yel', t: `${Number(RY.ym.slice(5))}월분 로열티 ${fmt(Math.round(RY.amount / 1000) / 10, 1)}만 청구 전 (${RY.due - RY.issued}곳)`, s: '회계 › 로열티 청구에서 청구서를 발행하세요', go: goHref('acct') });
  if (noRoy && PHASE2) A.push({ c: 'yel', t: `가맹점 ${noRoy}곳 로열티 조건 미입력`, s: '회계 › 로열티에서 입력하면 매월 청구액이 계산됩니다', go: goHref('acct', 'royset') });
  const I = k.ins;
  if (I) {
    I.reviews.neg7.forEach((x) => A.push({ c: 'red', t: `${x.name} 부정 리뷰 ${x.n}건`, s: '최근 7일 · 답글과 매장 확인이 필요해요', go: goHref('mkt', 'reply'), store: x.name }));
    I.todo.overdueActions.forEach((x) => A.push({ c: 'red', t: `${x.name} 개선 요청 ${x.n}건 기한 지남`, s: '매장 점검 › 개선 요청', go: goHref('sv'), store: x.name }));
    if (I.reviews.todo30) A.push({ c: 'yel', t: `답글 안 단 리뷰 ${I.reviews.todo30}건`, s: '최근 30일 네이버 플레이스', go: goHref('mkt', 'reply') });
    if (I.todo.ownerRequests) A.push({ c: 'yel', t: `점주 요청 ${I.todo.ownerRequests}건 답변 대기`, s: '점주 소통 › 점주 요청', go: goHref('notice', 'req') });
    if (I.todo.approvals) A.push({ c: 'yel', t: `승인 대기 ${I.todo.approvals}건`, s: '게시 · 답글 · 발송 전 확인', go: goHref('approvals') });
    if (I.todo.newLeads) A.push({ c: 'blu', t: `새 창업 문의 ${I.todo.newLeads}건`, s: '최근 7일 · 상담 전 단계', go: goHref('open') });
    if (I.reviews.lastSync?.status === 'FAILED') A.push({ c: 'yel', t: '네이버 리뷰 수집 실패', s: I.reviews.lastSync.error?.slice(0, 60) || '맥미니 수집기를 확인해 주세요', go: goHref('routines') });
  }
  return A;
}

// ───────────────────────── 4. 요약 · KPI · 추이 · 발주 · 매장별 (viewDashBase)

const CHIPS = PHASE2
  ? ['오늘 브리핑 해줘', '어제 리뷰 몇 개 달렸어?', '오늘 발주 안 한 매장 어디야?', '이번 달 미수금 얼마야?', '요즘 프랜차이즈 뉴스 있어?']
  : ['오늘 브리핑 해줘', '어제 리뷰 몇 개 달렸어?', '오늘 발주 안 한 매장 어디야?', '이번 달 매출 어때?', '요즘 프랜차이즈 뉴스 있어?'];

export function DashBase({ k }: { k: KkData }) {
  const router = useRouter();
  // 계약서 카드 · 챙길 일의 로열티 알림 (받으면 다시 그린다)
  const CS = useAcctStats()?.contracts;
  const ym = lastSalesYm(k),
    y = ym.slice(0, 4),
    m = Number(ym.slice(5));
  const cur = brandSales(k, ym),
    prev = brandSales(k, addYm(ym, -12)),
    mom = brandSales(k, addYm(ym, -1));
  const op = openStores(k);
  const dir = op.filter((s) => s.type === 'DIRECT').length;
  const td = today();
  const todayO = (k.orders ?? []).filter((o) => o.orderDate === td && okOrder(o));
  const nOrders = k.orders ? todayO.length : (k.dash?.ordersToday ?? 0);
  const tAmt = sum(todayO.map((o) => o.total));
  const open = kstHour() < 15;
  const labels = Array.from({ length: 12 }, (_, i) => i + 1 + '월');
  const K = mtdKpi(k);
  const MTB = (() => {
    if (!K || brandSales(k, ymNow()) != null) return null;
    const dd = K.dd || 1;
    const dim = dimOf(ymNow());
    return { mtd: K.mtd, dd, proj: (K.mtd / dd) * dim, m: Number(ymNow().slice(5)), i: Number(ymNow().slice(5)) - 1 };
  })();
  const ser: Series[] = k.years.slice(-2).map((yy, i, arr) => ({
    name: yy + '년',
    color: i === arr.length - 1 ? '#e5432f' : '#6b6b73',
    w: i === arr.length - 1 ? 2.4 : 1.6,
    dash: i !== arr.length - 1,
    lab: i === arr.length - 1 ? 'below' : 'above',
    labBold: i === arr.length - 1,
    labColor: i === arr.length - 1 ? '#e5432f' : '#8a8a92',
    data: labels.map((_, j) => brandSales(k, yy + '-' + String(j + 1).padStart(2, '0'))),
  }));
  if (MTB && ser.length && k.years.slice(-1)[0] === ymNow().slice(0, 4)) {
    const c0 = ser[ser.length - 1];
    const prevV = MTB.i > 0 ? c0.data[MTB.i - 1] : null;
    ser.push({ name: MTB.m + '월 예상 (지금 속도)', color: '#e5432f', w: 2, dash: true, lab: 'below', labIdx: MTB.i, labPre: '예상 ', data: labels.map((_, j) => (j === MTB.i ? Math.round(MTB.proj) : j === MTB.i - 1 ? prevV : null)) });
    ser.push({ name: MTB.m + '월 누적 (1~' + MTB.dd + '일)', color: '#f4a08f', w: 2, data: labels.map((_, j) => (j === MTB.i ? Math.round(MTB.mtd) : null)) });
  }
  const A = alertsList(k);
  const ordered = new Set(todayO.map((o) => o.storeId));
  const ssN = k.stores.map((s) => s.name).filter((n) => salesOf(k, n, ym) != null && salesOf(k, n, addYm(ym, -12)) != null);
  const ssC = sum(ssN.map((n) => salesOf(k, n, ym)!)),
    ssP = sum(ssN.map((n) => salesOf(k, n, addYm(ym, -12))!));
  const yoy = ssP ? ssC / ssP - 1 : prev && cur != null ? cur / prev - 1 : null,
    mm = mom && cur != null ? cur / mom - 1 : null;
  const notOrd = op.filter((s) => !ordered.has(s.id)).length;
  const R7 = k.ins?.reviews.d7.n ?? 0;
  const HS = heroSales(k);
  const ic = (key: string) => (
    <span className="ki">
      <Svg k={key} s={15} />
    </span>
  );

  // 매장별 이번 달 매출 (1일~어제)
  const storeMonth = (() => {
    const D0 = k.daily;
    const ym0 = td.slice(0, 7);
    const last = D0.reduce((mx, r) => (r.date > mx && r.date < td && r.date.slice(0, 7) === ym0 ? r.date : mx), '');
    if (!last)
      return (
        <div className="card">
          <h3>매장별 이번 달 매출</h3>
          <div className="empty">이번 달 일매출이 아직 없어요</div>
        </div>
      );
    const dd = Number(last.slice(8));
    const m0 = Number(ym0.slice(5));
    const inR = (r: { date: string }, yy: string, n: number) => r.date.slice(0, 7) === yy && Number(r.date.slice(8)) <= n;
    const sumBy = (yy: string) => {
      const o: Record<string, number> = {};
      D0.forEach((r) => {
        if (inR(r, yy, dd)) o[r.store] = (o[r.store] || 0) + (Number(r.amount) || 0);
      });
      return o;
    };
    const C = sumBy(ym0),
      P = sumBy(addYm(ym0, -1)),
      Y = sumBy(addYm(ym0, -12));
    const daysOf = (n: string) =>
      Array.from({ length: dd }, (_, i) => {
        const d = ym0 + '-' + String(i + 1).padStart(2, '0');
        return D0.filter((r) => r.date === d && r.store === n).reduce((a, r) => a + (Number(r.amount) || 0), 0);
      });
    const rs = op.map((s) => ({ s, c: C[s.name], p: P[s.name], y: Y[s.name] })).sort((a, b) => (b.c || 0) - (a.c || 0));
    const tc = sum(rs.map((r) => r.c || 0)),
      tp = sum(rs.filter((r) => r.c && r.p).map((r) => r.p)),
      tcp = sum(rs.filter((r) => r.c && r.p).map((r) => r.c)),
      ty = sum(rs.filter((r) => r.c && r.y).map((r) => r.y)),
      tcy = sum(rs.filter((r) => r.c && r.y).map((r) => r.c));
    const pc = (a?: number, b?: number) => {
      if (!a || !b) return <td className="n mut">—</td>;
      const v = a / b - 1;
      return <td className={`n ${v < -0.1 ? 'red' : v > 0 ? 'grn' : ''}`}>{pctS(v)}</td>;
    };
    return (
      <div className="card">
        <h3>
          매장별 {m0}월 매출{' '}
          <span className="xs mut" style={{ fontWeight: 600 }}>
            1~{dd}일
          </span>
          <span className="r">
            <button className="btn sm" onClick={() => router.push(goHref('sales', 'rank'))}>
              순위 보기
            </button>
          </span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th>구분</th>
                <th className="n">
                  {m0}월 (1~{dd}일)
                </th>
                <th className="n">지난달 대비</th>
                <th className="n">작년 대비</th>
                <th>이번 달 일별</th>
                <th>상태</th>
              </tr>
              {rs.map((r) => (
                <tr key={r.s.id}>
                  <td>{r.s.name}</td>
                  <td>{typeTag(r.s.type)}</td>
                  <td className="n b">{r.c ? man(Math.round(r.c * 10) / 10) : <span className="xs mut">POS 미연동</span>}</td>
                  {pc(r.c, r.p)}
                  {pc(r.c, r.y)}
                  <Html as="td" html={r.c ? spark(daysOf(r.s.name)) : ''} />
                  <td>
                    {statusTag(r.s.status)}
                    {r.s.note && /확인/.test(r.s.note) ? (
                      <>
                        {' '}
                        <span className="tag yel" title={r.s.note}>
                          확인
                        </span>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="b">합계</td>
                <td />
                <td className="n b">{man(Math.round(tc * 10) / 10)}</td>
                {pc(tcp, tp)}
                {pc(tcy, ty)}
                <td />
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          이번 달 1일~{dd}일(어제까지 확정) 매출이에요. 지난달 · 작년도 같은 날짜까지 비교해요.
        </div>
      </div>
    );
  })();

  return (
    <>
      {/* 넓은 화면 기존 요약 (홈에서는 CSS 로 숨김 — 기존과 같음) */}
      <div className="hero">
        <div className="hi">
          <span className="livedot" />
          깍두기 오늘의 요약
        </div>
        <h2>
          {HS ? (
            <>
              {HS.M}월 매출 <em>{man(Math.round(HS.mtd))}</em> · {HS.ydLabel} <em>{man(Math.round(HS.yday))}</em>
            </>
          ) : (
            <>
              {m}월 브랜드 매출 <em>{eok(cur)}</em>
            </>
          )}
        </h2>
        {HS ? (
          <div className="sum hs-cmp">
            {[
              HS.pm ? (
                <span key="pm">
                  지난달 같은 기간보다 <Pc v={HS.mtd / HS.pm - 1} cls="b" />
                </span>
              ) : null,
              HS.lw ? (
                <span key="lw">
                  {/^어제/.test(HS.ydLabel) ? '어제는' : HS.ydLabel + '은'} 지난주 같은 요일보다 <Pc v={HS.yday / HS.lw - 1} cls="b" />
                </span>
              ) : null,
              HS.proj ? <span key="pj">이 속도면 {HS.M}월 약 {man(Math.round(HS.proj / 100) * 100)}</span> : null,
              <span key="n">
                {HS.nSt}곳 기준{HS.partial ? ' (POS 연동 전 매장 제외)' : ''}
              </span>,
            ]
              .filter(Boolean)
              .flatMap((x, i) => (i ? [' · ', x] : [x]))}
          </div>
        ) : null}
        <div className="sum">
          {open ? `오늘 발주 ${nOrders}건 · 미발주 ${notOrd}곳 · 마감까지 ${remain()} · ` : `오늘 발주 마감 · ${nOrders}건 접수 · `}최근 7일 리뷰 {R7}건 · 챙길 일 {A.length}건
        </div>
        <div className="cmd">
          <input
            id="cmd_ask"
            placeholder="깍두기에게 물어보세요 · 예: 어제 리뷰 몇 개야?"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) askAi(e.currentTarget.value, router);
            }}
          />
          <button className="ibtn" title="말하기" aria-label="말하기" onClick={orbTap}>
            <Svg k="mic" s={18} />
          </button>
          <button
            className="ibtn send"
            title="보내기"
            onClick={() => askAi((document.getElementById('cmd_ask') as HTMLInputElement | null)?.value ?? '', router)}
          >
            <Svg k="up" s={18} />
          </button>
        </div>
        <div className="chips">
          {CHIPS.map((q) => (
            <button key={q} className="chip" onClick={() => askAi(q, router)}>
              {q}
            </button>
          ))}
        </div>
      </div>

      <div className="grid g4">
        {K ? (
          <div className="card kpi hl" style={{ cursor: 'pointer' }} onClick={() => router.push(goHref('sales', 'daily'))}>
            <div className="l">
              {ic('sales')}
              {K.label}
            </div>
            <div className="v">{eok(Math.round(K.mtd))}</div>
            <div className="s">
              <Delta v={K.mom} />
              <span className="mut">지난달 같은 기간</span>
              <Delta v={K.yoy} />
              <span className="mut">작년 같은 기간</span>
            </div>
          </div>
        ) : (
          <div className="card kpi hl">
            <div className="l">
              {ic('sales')}
              {y}년 {m}월 브랜드 매출
            </div>
            <div className="v">{eok(cur)}</div>
            <div className="s">
              <Delta v={yoy} />
              <span className="mut">전년(같은 매장)</span>
              <Delta v={mm} />
              <span className="mut">전월</span>
            </div>
          </div>
        )}
        <div className="card kpi">
          <div className="l">
            {ic('dash')}운영 매장
          </div>
          <div className="v">{op.length}곳</div>
          <div className="s mut">
            직영 {dir} · 가맹 {op.length - dir} · 폐업 {k.stores.length - op.length}
          </div>
        </div>
        <div className="card kpi" style={{ cursor: 'pointer' }} onClick={() => router.push(goHref('logi', 'today'))}>
          <div className="l">
            {ic('logi')}오늘 물류 발주
          </div>
          <div className="v">
            {nOrders}건 <span style={{ fontSize: 18, color: 'var(--mut)' }}>{eok(Math.round(tAmt / 10000))}</span>
          </div>
          <div className="s">
            {open ? (
              <>
                <span className="delta up">● 발주 가능</span>
                <span className="mut">마감까지 {remain()}</span>
              </>
            ) : (
              <>
                <span className="delta dn">● 마감</span>
                <span className="mut">내일 0시부터</span>
              </>
            )}
          </div>
        </div>
        {PHASE2 && (
        <div className="card kpi" style={{ cursor: 'pointer' }} onClick={() => router.push(goHref('contract'))}>
          <div className="l">
            {ic('contract')}계약서
          </div>
          <div className="v">
            {CS ? CS.wait + '건' : '—'} <span style={{ fontSize: 15, color: 'var(--mut)', fontWeight: 600 }}>서명 대기</span>
          </div>
          <div className="s mut">{CS ? `완료 ${CS.done} · 전체 ${CS.total}` : '불러오는 중'}</div>
        </div>
        )}
      </div>

      <div className="grid g2" style={{ marginTop: 16, gridTemplateColumns: '1.6fr 1fr' }}>
        <div className="card">
          <h3>
            월 브랜드 매출 추이<span className="r mut sm">단위 만원 · 구글 시트 &apos;매장 월 매출 현황&apos;</span>
          </h3>
          <Html html={lineChart(labels, ser)} />
          {MTB ? (
            <div className="xs mut" style={{ marginTop: 6 }}>
              {MTB.m}월(진행 중): 1~{MTB.dd}일 누적 <b style={{ color: 'var(--tx)' }}>{man(Math.round(MTB.mtd))}</b> · 이 속도면 월말 약{' '}
              <b style={{ color: 'var(--tx)' }}>{man(Math.round(MTB.proj / 100) * 100)}</b> (점선) · 작년 {MTB.m}월 {man(brandSales(k, addYm(ymNow(), -12)))}
            </div>
          ) : null}
        </div>
        {(<div className="card">
          <h3>
            오늘 발주 현황{' '}
            <span className="r">
              <button className="btn sm" onClick={() => router.push(goHref('logi', 'today'))}>
                발주 관리
              </button>
            </span>
          </h3>
          {op.map((s) => {
            const os = todayO.filter((o) => o.storeId === s.id);
            return (
              <div key={s.id} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
                <span className="grow">
                  {s.name} {s.type === 'DIRECT' ? <span className="tag blu">직영</span> : null}
                </span>
                {os.length ? (
                  <>
                    <span className={`tag ${os.some((o) => o.status === 'SUBMITTED') ? 'yel' : 'grn'}`}>{os.map((o) => ORDER_KO[o.status]).join('·')}</span>
                    <b>{won(sum(os.map((o) => o.total)))}</b>
                  </>
                ) : (
                  <span className="mut sm">미발주</span>
                )}
              </div>
            );
          })}
          <div className="sm mut" style={{ marginTop: 8 }}>
            미발주 {notOrd}곳 · 배송일 내일
          </div>
        </div>)}
      </div>

      <div className="grid g2" style={{ marginTop: 16, gridTemplateColumns: '1.6fr 1fr' }}>
        {storeMonth}
        <div className="col">
          <div className="card">
            <h3>
              챙길 일 <span className="r mut sm">{A.length}건</span>
            </h3>
            {A.length ? (
              A.map((a, i) => (
                <div
                  key={i}
                  className="row"
                  style={{ padding: '7px 0', borderBottom: '1px solid var(--line)', cursor: 'pointer', alignItems: 'flex-start' }}
                  onClick={() => router.push(a.go)}
                >
                  <span className={`tag ${a.c}`} style={{ marginTop: 2 }}>
                    <span className="d" />
                  </span>
                  <div>
                    <div>{a.t}</div>
                    <div className="xs mut">{a.s}</div>
                  </div>
                </div>
              ))
            ) : (
              <div className="empty">급한 일이 없습니다</div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

// ───────────────────────── 5. 한눈에 보는 인사이트 (dashExtra)

export function DashExtra({ k }: { k: KkData }) {
  const router = useRouter();
  const RY = useAcctStats()?.royalty;
  const ym = lastSalesYm(k),
    m = Number(ym.slice(5));
  const op = openStores(k);
  const td = today(),
    y0 = td.slice(0, 7);
  // 이번 달(1일~어제 확정) 매장별 매출. 없으면 지난 달 값
  const MT = (() => {
    const last = k.daily.reduce((mx, r) => (r.date > mx && r.date < td && r.date.slice(0, 7) === y0 ? r.date : mx), '');
    if (!last) return null;
    const o: Record<string, number> = {};
    k.daily.forEach((r) => {
      if (r.date.slice(0, 7) === y0 && r.date <= last) o[r.store] = (o[r.store] || 0) + (Number(r.amount) || 0);
    });
    return { o, dd: Number(last.slice(8)), lbl: Number(y0.slice(5)) + '월(1~' + Number(last.slice(8)) + '일)' };
  })();
  const sv = (n: string) => (MT ? MT.o[n] || 0 : salesOf(k, n, ym) || 0);
  const mL = MT ? MT.lbl : m + '월';
  // 1. 매장별 매출 비중
  const sp: Part[] = op
    .map((s) => ({ n: s.name, v: sv(s.name), c: '' }))
    .filter((p) => p.v > 0)
    .sort((a, b) => b.v - a.v)
    .map((p, i) => ({ ...p, c: DXP[i % DXP.length] }));
  const tot = sum(sp.map((p) => p.v));
  // 2. 직영 vs 가맹
  const dv = sum(op.filter((s) => s.type === 'DIRECT').map((s) => sv(s.name))),
    fv = sum(op.filter((s) => s.type !== 'DIRECT').map((s) => sv(s.name)));
  const p2: Part[] = [
    { n: '직영', v: dv, c: '#38bdf8' },
    { n: '가맹', v: fv, c: '#ff8a3d' },
  ];
  // 3. 리뷰 감성 (30일)
  const RV = k.ins?.reviews;
  const p3: Part[] = [
    { n: '긍정', v: RV?.d30.pos ?? 0, c: '#34d399' },
    { n: '중립', v: RV?.d30.neu ?? 0, c: '#94a3b8' },
    { n: '부정', v: RV?.d30.neg ?? 0, c: '#ff5c5c' },
  ];
  // 4. 매장별 전년 비교 막대
  const PY = (() => {
    if (!MT) return null;
    const py0 = addYm(y0, -12);
    const o: Record<string, number> = {};
    k.daily.forEach((r) => {
      if (r.date.slice(0, 7) === py0 && Number(r.date.slice(8)) <= MT.dd) o[r.store] = (o[r.store] || 0) + (Number(r.amount) || 0);
    });
    return o;
  })();
  const rows = op
    .map((s) => ({ n: s.name, c: MT ? MT.o[s.name] || null : salesOf(k, s.name, ym), p: MT ? PY![s.name] || null : salesOf(k, s.name, addYm(ym, -12)) }))
    .filter((r): r is { n: string; c: number; p: number | null } => r.c != null)
    .sort((a, b) => b.c - a.c);
  const mx = Math.max(1, ...rows.map((r) => Math.max(r.c || 0, r.p || 0)));
  // 6. 히트맵
  const months = Array.from({ length: 12 }, (_, j) => addYm(ym, j - 11));
  // 7. 마케팅 스냅샷 (최근 수집값 합계, 7일 증가)
  const SN = k.ins?.sns;
  const sv0 = (x: { value: number } | null | undefined) => (x ? fmt(x.value) : '—');
  const d7s = (x: { d7: number | null; n: number } | null | undefined, unit: string, base: string) =>
    x ? (x.d7 != null ? `7일 ${x.d7 >= 0 ? '+' : ''}${fmt(x.d7)}${unit} · ${base}` : `${base} · 7일 증가 쌓이는 중`) : '아직 수집 전';
  const mk = (cls: string, t: string, v: string, s: string, go2: string) => (
    <div key={cls} className={`card mk ${cls}`} style={{ cursor: 'pointer' }} onClick={() => router.push(goHref('mkt', go2))}>
      <div className="mkh">
        <span className="mkd" />
        {t}
      </div>
      <div className="mkv">{v}</div>
      <div className="xs mut">{s}</div>
    </div>
  );

  return (
    <>
      <div className="dxh">
        <span className="livedot" />
        한눈에 보는 인사이트
      </div>
      <div className="grid g3">
        <div className="card">
          <h3>{mL} 매장별 매출 비중</h3>
          <Html className="dxw" html={donutSVG(sp, 150, 20, '<b>' + eok(tot) + '</b><span>브랜드 합계</span>') + dxLegend(sp, (v) => man(v))} />
        </div>
        <div className="card">
          <h3>
            직영 · 가맹 구성{' '}
            <span className="xs mut" style={{ fontWeight: 600 }}>
              {mL}
            </span>
          </h3>
          <Html className="dxw" html={donutSVG(p2, 150, 20, '<b>' + (tot ? Math.round((fv / tot) * 100) : 0) + '%</b><span>가맹 비중</span>') + dxLegend(p2, (v) => man(v))} />
          {PHASE2 && (
            <div className="dxs" style={{ cursor: 'pointer' }} onClick={() => router.push(goHref('acct'))}>
              <span className="sm mut">{RY ? Number(RY.ym.slice(5)) : m}월분 로열티</span>
              <b>{RY ? fmt(Math.round(RY.amount / 1000) / 10, 1) + '만' : '—'}</b>
            </div>
          )}
        </div>
        <div className="card" style={{ cursor: 'pointer' }} onClick={() => router.push(goHref('mkt', 'reply'))}>
          <h3>리뷰 감성 · 최근 30일</h3>
          <Html className="dxw" html={donutSVG(p3, 150, 20, '<b>' + fmt(RV?.d30.n ?? 0) + '</b><span>새 리뷰</span>') + dxLegend(p3, (v) => v + '건')} />
          <div className="dxs">
            <span className="sm mut">답글 필요</span>
            <b className={RV?.todo30 ? 'red' : 'grn'}>{RV ? RV.todo30 + '건' : '—'}</b>
          </div>
        </div>
      </div>
      <div className="grid g4" style={{ marginTop: 16 }}>
        {[
          mk('nv', '네이버 방문자 리뷰', sv0(SN?.naverReviews), d7s(SN?.naverReviews, '건', (SN?.naverReviews?.n ?? 0) + '곳 합계'), 'naver'),
          mk('ig', '인스타 팔로워', sv0(SN?.instagram), d7s(SN?.instagram, '명', '본사 + 매장 계정 ' + (SN?.instagram?.n ?? 0) + '개'), 'insta'),
          mk('th', '스레드 팔로워 · 조회', sv0(SN?.threads) + ' · ' + sv0(SN?.threadsViews), d7s(SN?.threads, '명', '조회는 최근 게시물 합계'), 'threads'),
          mk('kk', '카카오톡 친구', sv0(SN?.kakao), d7s(SN?.kakao, '명', '매장 채널 ' + (SN?.kakao?.n ?? 0) + '개'), 'kakao'),
        ]}
      </div>
      <div className="grid g2" style={{ marginTop: 16, gridTemplateColumns: '1.4fr 1fr' }}>
        <div className="card">
          <h3>
            매장별 {mL} 매출 · {MT ? '작년 같은 기간' : '전년 같은 달'}{' '}
            <span className="r legend">
              <span>
                <i style={{ background: 'linear-gradient(90deg,#ff4b2b,#ff9a5c)' }} />
                올해
              </span>
              <span>
                <i style={{ background: 'rgba(148,163,184,.55)' }} />
                작년
              </span>
            </span>
          </h3>
          {rows.map((r) => {
            const d = r.p ? r.c / r.p - 1 : null;
            return (
              <div key={r.n} className="gb">
                <span className="sm gn">{r.n}</span>
                <div className="gbars">
                  <i className="cur" style={{ width: ((r.c / mx) * 100).toFixed(1) + '%' }} />
                  <i className="prv" style={{ width: (((r.p || 0) / mx) * 100).toFixed(1) + '%' }} />
                </div>
                <b className="sm" style={{ width: 64, textAlign: 'right' }}>
                  {man(r.c)}
                </b>
                <span className={`xs ${d == null ? 'mut' : d < 0 ? 'red' : 'grn'}`} style={{ width: 54, textAlign: 'right' }}>
                  {pctS(d)}
                </span>
              </div>
            );
          })}
        </div>
        <div className="card">
          <h3>
            잘 팔리는 메뉴 TOP 5{' '}
            <span className="r">
              <Link href={goHref('sales', 'menu')} className="sm blu">
                메뉴 판매 →
              </Link>
            </span>
          </h3>
          {k.ins?.menu.items.length ? (
            <>
              {k.ins.menu.items.map((x, i) => {
                const mx0 = k.ins!.menu.items[0].qty || 1;
                return (
                  <div key={x.name} className="gb">
                    <span className="sm gn">
                      {i + 1}. {x.name}
                    </span>
                    <div className="gbars">
                      <i className="cur" style={{ width: ((x.qty / mx0) * 100).toFixed(1) + '%' }} />
                    </div>
                    <b className="sm" style={{ width: 64, textAlign: 'right' }}>
                      {fmt(x.qty)}개
                    </b>
                    <span className="xs mut" style={{ width: 54, textAlign: 'right' }}>
                      {man(Math.round(x.amount / 1000) / 10)}
                    </span>
                  </div>
                );
              })}
              <div className="xs mut" style={{ marginTop: 6 }}>
                {Number(k.ins.menu.month.slice(5))}월{k.ins.menu.month === ymNow() ? ' (진행 중)' : ''} · POS 연동 매장 · 수량 순
              </div>
            </>
          ) : (
            <div className="empty">POS 메뉴 판매 데이터가 아직 없어요</div>
          )}
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>
          매장별 전년 대비 히트맵 <span className="r mut sm">최근 12개월 · 초록 = 작년보다 증가, 빨강 = 감소</span>
        </h3>
        <div className="tw">
          <table className="heat">
            <tbody>
              <tr>
                <th>매장</th>
                {months.map((x) => (
                  <th key={x} className="n">
                    {Number(x.slice(5))}월
                  </th>
                ))}
              </tr>
              {op.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  {months.map((x) => {
                    const c = salesOf(k, s.name, x),
                      p = salesOf(k, s.name, addYm(x, -12));
                    const d = c != null && p ? c / p - 1 : null;
                    return (
                      <td key={x} className="n" style={{ background: heatColor(d) }} title={`${x} ${man(c)} / 전년 ${man(p)}`}>
                        {d == null ? <span className="mut">·</span> : (d > 0 ? '+' : '') + Math.round(d * 100)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

