'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon, Sk, SkList, TbDelta, TbPanel, TbSelect, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { storeShort } from '@/design/brand';
import { addDays, openStores, placeIdOf, placeUrl, today, useMktSummary, type InboxItem, type MktStoreRow, type Store } from '../common';
import { rvPer, type Growth, type ReviewAi, type Unit } from '../naver';
import {
  ExtLink,
  Gain,
  MktAlert,
  MktBars,
  MktEmpty,
  MktFlow,
  MktLine,
  MktMore,
  MktSeg,
  MktSkN,
  MktSync,
  PeriodBars,
  agoText,
  collectorAgo,
  collectorNote,
  lastAt,
  md,
  n0,
  pctOf,
  sumOrNull,
  useCollector,
  type LinePt,
  type Mode,
  type PBar,
} from './mkt-ui';
import { ImportReviewsN } from './import-n';

/**
 * 네이버 플레이스 리뷰 (2차).
 * 먼저 답하는 것: 리뷰가 얼마나 들어오고 있나(새 리뷰 흐름) · 별점은 괜찮나 · 어느 매장이 부정 리뷰 · 답글이 밀렸나.
 * 순서: 조절 줄 → 대표 숫자 | 새 리뷰 흐름(시안 A · B · C) → 매장별 → AI 분석 → 리뷰 읽기 → 반응 흐름 → 네이버 리뷰 수 흐름
 * 숫자 · API 는 기존 화면(naver.tsx)과 같다: mkt/summary · mkt/growth · mkt/inbox · mkt/review-analysis · mkt/reviews/import
 */

const UNITS: readonly (readonly [Unit, string])[] = [
  ['week', '주별'],
  ['month', '월별'],
  ['year', '연도별'],
];
const UN: Record<Unit, { cur: string; prev: string; prev2: string; avg: string; avg2: string; per: string; n: number; one: string }> = {
  week: { cur: '이번 주', prev: '지난 주', prev2: '그 전 주', avg: '최근 4주', avg2: '그 전 4주', per: '주마다', n: 12, one: '주' },
  month: { cur: '이번 달', prev: '지난달', prev2: '그 전 달', avg: '최근 4개월', avg2: '그 전 4개월', per: '달마다', n: 12, one: '달' },
  year: { cur: '올해', prev: '지난해', prev2: '그 전 해', avg: '최근 4년', avg2: '그 전 4년', per: '해마다', n: 8, one: '해' },
};
const prevKey = (k: string, unit: Unit) => {
  if (unit === 'week') return addDays(k, -7);
  if (unit === 'month') {
    const [y, m] = k.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  }
  return String(Number(k) - 1);
};
/** 오래된 것 → 지금 (마지막이 진행 중인 기간) */
function periodKeys(unit: Unit, n: number) {
  const out: string[] = [];
  let k = rvPer(today(), unit);
  for (let i = 0; i < n; i++) {
    out.unshift(k);
    k = prevKey(k, unit);
  }
  return out;
}
const perLabel = (k: string, unit: Unit) => (unit === 'week' ? md(k) : unit === 'month' ? `${Number(k.slice(5))}월` : k);
const perFull = (k: string, unit: Unit) => (unit === 'week' ? `${md(k)}에 시작한 주` : unit === 'month' ? `${k.slice(0, 4)}년 ${Number(k.slice(5))}월` : `${k}년`);
/** 진행 중인 기간: [지난 날 수, 전체 날 수] */
function elapsed(unit: Unit): [number, number] {
  const [y, m, d] = today().split('-').map(Number);
  if (unit === 'week') return [((new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7) + 1, 7];
  if (unit === 'month') return [d, new Date(Date.UTC(y, m, 0)).getUTCDate()];
  return [Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 864e5) + 1, Math.round((Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5)];
}
const chg = (a: number, b: number) => (b ? ((a - b) / b) * 100 : null);
const cntOf = (g: Growth | null, id: string, k: string) => g?.[id]?.[k] ?? { text: 0, short: 0 };
function growthOf(g: Growth | null, ids: string[], unit: Unit, n = UN[unit].n) {
  const keys = periodKeys(unit, n);
  const V = keys.map((k) =>
    ids.reduce(
      (a, id) => {
        const v = cntOf(g, id, k);
        return { text: a.text + v.text, short: a.short + v.short };
      },
      { text: 0, short: 0 },
    ),
  );
  return { keys, V, tot: V.map((v) => v.text + v.short) };
}
const fmtR = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(2));
/** 매장 상태: 부정 리뷰가 몰렸나(빨강) · 답글이 밀렸나(주황) */
const toneOf = (p: MktStoreRow | undefined) => (!p ? '' : p.neg >= 4 ? 'is-risk' : p.todo >= 10 ? 'is-warn' : '');

type Sort = 'new' | 'neg' | 'todo' | 'low';
const SORTS: readonly (readonly [Sort, string])[] = [
  ['new', '새 리뷰 순'],
  ['neg', '부정 순'],
  ['todo', '답글 필요 순'],
  ['low', '별점 낮은 순'],
];

export function NaverN({ rows, go }: { rows: Store[]; go: (k: string) => void }) {
  const top = useOption('mkt_nv_top');
  const [sel, setSel] = useState('');
  const [unit, setUnit] = useState<Unit>('week');
  const [g, setG] = useState<Growth | null>(null);
  const [items, setItems] = useState<InboxItem[] | null>(null);
  const [imp, setImp] = useState(false);
  const { d, ready, reload } = useMktSummary();
  const col = useCollector();

  useEffect(() => {
    setG(null);
    api<{ byStore: Growth }>(`mkt/growth?unit=${unit}`)
      .then((r) => setG(r.byStore))
      .catch(() => setG({}));
  }, [unit]);
  // 수집 리뷰 (최근 500건): 별점 분포 · 반응 흐름 · 리뷰 읽기. 새로고침 · 붙여넣기 뒤(d 바뀜)에도 다시 받는다
  useEffect(() => {
    setItems(null);
    api<InboxItem[]>(`mkt/inbox?ch=nv&f=all&limit=500${sel ? `&storeId=${sel}` : ''}`)
      .then(setItems)
      .catch(() => setItems([]));
  }, [sel, d]);

  const open = openStores(rows);
  // 플레이스 주소가 있거나 수집한 리뷰가 있는 매장
  const S = open.filter((s) => placeIdOf(s) || d?.stores.some((p) => p.storeId === s.id && p.total));
  const per = (d?.stores ?? []).filter((p) => S.some((s) => s.id === p.storeId));
  const perOf = (id: string) => per.find((p) => p.storeId === id);
  const P = sel ? per.filter((p) => p.storeId === sel) : per;
  const selStore = S.find((s) => s.id === sel);
  const scope = selStore ? storeShort(selStore.name) : '전체 매장';
  const ids = sel ? [sel] : S.map((s) => s.id);
  const pick = useCallback((id: string) => setSel((cur) => (cur === id ? '' : id)), []);

  if (!ready) return <MktSkN label="네이버 리뷰를 불러오는 중" />;

  const sum = (f: (p: MktStoreRow) => number | null) => sumOrNull(P.map(f));
  const visitors = sum((p) => p.visitorReviews);
  const rs = P.map((p) => p.rating).filter((x): x is number => x != null);
  const rating = rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null;
  const hidden = P.length - rs.length;
  const n30 = sum((p) => p.new30) ?? 0;
  const pos30 = sum((p) => p.pos) ?? 0;
  const neg30 = sum((p) => p.neg) ?? 0;
  const todo = sum((p) => p.todo) ?? 0;
  const collected = sum((p) => p.total) ?? 0;

  const sync = d?.lastSync;
  const cm = collectorAgo(col);
  const colBad = !!col && (!col.configured || cm == null || cm > 60);
  const options: TbOption[] = [{ value: '', label: '전체 매장' }, ...S.map((s) => ({ value: s.id, label: storeShort(s.name), hint: s.type === 'DIRECT' ? '직영' : undefined }))];

  const growth = <GrowthView g={g} ids={ids} unit={unit} onUnit={setUnit} />;

  return (
    <div className="tb-stack tb-mkt-an">
      <div className="tb-ctl">
        <TbSelect label="매장" value={sel} options={options} onChange={setSel} searchable />
        <div className="tb-mkt-ctl-r">
          {sync ? (
            <MktSync tone={sync.status === 'FAILED' ? 'risk' : 'ok'} label={sync.status === 'FAILED' ? '수집 실패' : '수집됨'} sub={agoText(sync.at)} title={collectorNote(col)} />
          ) : (
            <MktSync tone="off" label="수집 전" title={collectorNote(col)} />
          )}
          <button type="button" className="tb-btn" onClick={reload}>
            <Icon name="refresh" size={16} />
            새로고침
          </button>
          <button type="button" className="tb-btn" onClick={() => setImp(true)}>
            <Icon name="copy" size={16} />
            리뷰 붙여넣기
          </button>
        </div>
      </div>

      {sync?.status === 'FAILED' && sync.error ? (
        <MktAlert tone="risk" head="수집 실패">
          {sync.error}
        </MktAlert>
      ) : colBad ? (
        <MktAlert head="수집기 확인">{collectorNote(col)}</MktAlert>
      ) : null}

      <TbPanel className="tb-hero tb-mkt-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">방문자 리뷰 · {scope}</p>
          <p className="tb-hero-v">
            {n0(visitors)}
            <span className="tb-u">건</span>
          </p>
          <p className="tb-hero-d tb-mkt-hl">
            <Gain chip v={sum((p) => p.d7)} unit="건" />
            지난 7일 · 오늘 <Gain v={sum((p) => p.today)} unit="건" />
          </p>
          <dl className="tb-kv">
            <div>
              <dt>평균 별점</dt>
              <dd>
                {hidden ? <span>비공개 {hidden}곳 빼고</span> : null}
                {fmtR(rating)}
              </dd>
            </div>
            <div>
              <dt>블로그 리뷰</dt>
              <dd>{n0(sum((p) => p.blogReviews))}건</dd>
            </div>
            <div>
              <dt>새 리뷰 · 30일</dt>
              <dd>
                <span>긍정 {pctOf(pos30, n30)}%</span>
                {n0(n30)}건
              </dd>
            </div>
            <div>
              <dt>부정 리뷰 · 30일</dt>
              <dd className={neg30 ? 'tb-mkt-bad' : undefined}>{n0(neg30)}건</dd>
            </div>
            <div>
              <dt>답글 필요</dt>
              <dd>
                <button type="button" className="tb-link" onClick={() => go('reply')} title="AI 댓글 관리에서 답글 달기">
                  {n0(todo)}건
                </button>
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          {!S.length ? (
            <MktEmpty
              head="아직 리뷰를 모으는 매장이 없어요"
              action={
                <button type="button" className="tb-btn" onClick={() => setImp(true)}>
                  리뷰 붙여넣기
                </button>
              }
            >
              매장 링크에 네이버 플레이스 주소를 넣으면 다음 수집부터 들어와요. 그 전에는 엑셀에서 복사해 붙여넣을 수 있어요.
            </MktEmpty>
          ) : top === 'b' ? (
            <StoreBoard S={S} perOf={perOf} sel={sel} onPick={pick} />
          ) : top === 'c' ? (
            <RatingView items={items} />
          ) : (
            growth
          )}
        </div>
      </TbPanel>

      {top !== 'a' && S.length ? <TbPanel>{growth}</TbPanel> : null}

      {S.length ? <StoreRows S={S} perOf={perOf} g={g} unit={unit} sel={sel} onPick={pick} /> : null}

      <AiPanel storeId={sel} name={selStore ? storeShort(selStore.name) : undefined} />

      <ReviewsPanel items={items} S={S} scope={scope} go={go} />

      <ReactionPanel items={items} scope={scope} />

      <CountPanel P={P} scope={scope} />

      <p className="tb-foot">
        {collectorNote(col)} · 방문자 · 블로그 리뷰 수와 별점은 네이버에 보이는 마지막 숫자, 새 리뷰 · 반응은 수집한 리뷰(전체 {n0(collected)}건) 기준이에요. 오늘 증가는 어제 마지막 숫자와 비교해요.
      </p>

      {imp && (
        <ImportReviewsN
          stores={open}
          cur={sel}
          onClose={() => setImp(false)}
          onDone={() => {
            setImp(false);
            reload();
          }}
        />
      )}
    </div>
  );
}

/* ---------- 새 리뷰 흐름 (윗부분 시안 A, 다른 시안에서는 아래 패널) ---------- */
function GrowthView({ g, ids, unit, onUnit }: { g: Growth | null; ids: string[]; unit: Unit; onUnit: (u: Unit) => void }) {
  const u = UN[unit];
  const { keys, V, tot } = growthOf(g, ids, unit);
  const n = keys.length;
  const [done, all] = elapsed(unit);
  const cur = tot[n - 1] ?? 0;
  const prev = tot[n - 2] ?? 0;
  const prev2 = tot[n - 3] ?? 0;
  const proj = done > 0 && done < all ? Math.round((cur * all) / done) : cur;
  const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const a4 = avg(tot.slice(-5, -1));
  const b4 = avg(tot.slice(-9, -5));
  const bars: PBar[] = keys.map((k, i) => {
    const now = i === n - 1;
    const c = i > 0 && !now ? chg(tot[i], tot[i - 1]) : null;
    return {
      key: k,
      label: perLabel(k, unit),
      total: tot[i],
      parts: [
        { cls: 's', v: V[i].short },
        { cls: 't', v: V[i].text },
      ],
      proj: now && proj > cur ? proj : undefined,
      now,
      d: now ? `예상 ${n0(proj)}` : c == null ? '—' : `${c > 0 ? '+' : ''}${Math.round(c)}%`,
      dCls: now || c == null ? '' : c > 0 ? 'tb-up' : c < 0 ? 'tb-down' : '',
      title: `${perFull(k, unit)}${now ? ' (진행 중)' : ''}: 글 리뷰 ${V[i].text} · 키워드 · 별점 ${V[i].short} = ${tot[i]}건`,
    };
  });
  return (
    <>
      <header className="tb-sec-h">
        <h2>새 리뷰</h2>
        <p>작성일 기준 · {u.per}</p>
        <div className="tb-sec-a">
          <MktSeg label="묶는 단위" items={UNITS} value={unit} onChange={onUnit} />
        </div>
      </header>
      {g === null ? (
        <div className="tb-mkt-sk-b" aria-hidden="true">
          {[46, 62, 38, 74, 55, 88, 60, 42, 70, 52, 80, 66].map((h, i) => (
            <Sk key={i} h={`${h}%`} r={4} />
          ))}
        </div>
      ) : (
        <>
          <div className="tb-mkt-ro">
            <span className="tb-readout">
              <span>{u.prev}</span>
              <b>{n0(prev)}건</b>
              <TbDelta v={chg(prev, prev2)} />
              <span>{u.prev2}보다</span>
            </span>
            <span className="tb-readout">
              <span>{u.avg} 평균</span>
              <b>{n0(Math.round(a4))}건</b>
              <TbDelta v={chg(a4, b4)} />
              <span>{u.avg2}보다</span>
            </span>
          </div>
          <PeriodBars bars={bars} label={`${u.per} 새 리뷰`} />
          <div className="tb-legend tb-mkt-legend">
            <span>
              <i className="tb-sw tb-mkt-sw-t" />글 리뷰
            </span>
            <span>
              <i className="tb-sw tb-sw-l" />
              키워드 · 별점 리뷰
            </span>
            <span>
              <i className="tb-sw tb-mkt-sw-p" />
              {u.cur} 끝까지 예상
            </span>
            <span>막대 아래 % = 바로 앞 {u.one}보다</span>
          </div>
        </>
      )}
    </>
  );
}

/* ---------- 매장 판 (윗부분 시안 B) ---------- */
function StoreBoard({ S, perOf, sel, onPick }: { S: Store[]; perOf: (id: string) => MktStoreRow | undefined; sel: string; onPick: (id: string) => void }) {
  return (
    <>
      <header className="tb-sec-h">
        <h2>매장 한눈에</h2>
        <p>칸을 누르면 그 매장만 봐요</p>
        <div className="tb-sec-a tb-legend">
          <span>
            <i className="tb-sw tb-mkt-sw-risk" />
            30일 부정 4건 이상
          </span>
          <span>
            <i className="tb-sw tb-mkt-sw-warn" />
            답글 필요 10건 이상
          </span>
        </div>
      </header>
      <div className="tb-mkt-board">
        {S.map((s) => {
          const p = perOf(s.id);
          return (
            <button key={s.id} type="button" className={`tb-mkt-cell ${toneOf(p)}`} aria-pressed={sel === s.id} onClick={() => onPick(s.id)}>
              <span className="n">
                <span>{storeShort(s.name)}</span>
                <em>{p?.rating == null ? '비공개' : fmtR(p.rating)}</em>
              </span>
              <span className="s">
                <span>새 리뷰 7일 {n0(p?.new7 ?? 0)}</span>
                <span>30일 {n0(p?.new30 ?? 0)}</span>
              </span>
              <span className="s">
                <span className={p?.neg ? 'tb-mkt-bad' : undefined}>부정 {n0(p?.neg ?? 0)}</span>
                <span className={(p?.todo ?? 0) >= 10 ? 'tb-mkt-warn' : undefined}>답글 필요 {n0(p?.todo ?? 0)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/* ---------- 별점 분포 · 달마다 평균 별점 (윗부분 시안 C) ---------- */
function RatingView({ items }: { items: InboxItem[] | null }) {
  const [sel, setSel] = useState<number | null>(null);
  if (items === null) return <SkList rows={5} avatar={false} title={false} card={false} />;
  const R = items.filter((x) => x.rating != null && x.rating >= 1 && x.rating <= 5);
  const tot = R.length;
  const avg = tot ? R.reduce((a, x) => a + (x.rating ?? 0), 0) / tot : null;
  const dist = [5, 4, 3, 2, 1].map((r) => ({ r, n: R.filter((x) => x.rating === r).length }));
  // 달마다 평균 (최근 12달, 3건 미만인 달은 비운다)
  const td = today();
  const months: string[] = [];
  for (let i = 11; i >= 0; i--) {
    const [y, m] = td.slice(0, 7).split('-').map(Number);
    const t = y * 12 + (m - 1) - i;
    months.push(`${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`);
  }
  const kst = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 7) : '');
  const all = months.map((k) => {
    const L = R.filter((x) => kst(x.at) === k);
    return { k, n: L.length, v: L.length >= 3 ? L.reduce((a, x) => a + (x.rating ?? 0), 0) / L.length : null };
  });
  // 리뷰가 쌓이기 전 빈 달은 앞에서 잘라 낸다 (적어도 6달은 남긴다)
  const first = all.findIndex((x) => x.v != null);
  const byM = first > 0 ? all.slice(Math.min(first, all.length - 6)) : all;
  const pts: LinePt[] = byM.map((x) => ({ label: `${Number(x.k.slice(5))}월`, v: x.v == null ? null : Math.round(x.v * 100) / 100 }));
  const i = sel ?? lastAt(pts);
  if (!tot)
    return (
      <MktEmpty head="별점이 있는 리뷰가 아직 없어요">수집하거나 붙여넣은 리뷰에 별점이 있으면 여기에 나눠서 보여 줘요.</MktEmpty>
    );
  return (
    <>
      <header className="tb-sec-h">
        <h2>별점</h2>
        <p>
          수집 리뷰 {n0(tot)}건 · 평균 {fmtR(avg)}
        </p>
      </header>
      <div className="tb-mkt-rt">
        <div>
          <h3 className="tb-mkt-h3">별점 나눔</h3>
          <MktBars
            label="별점 나눔"
            tight
            rows={dist.map((x) => ({ k: String(x.r), name: `${x.r}점`, v: x.n, sub: `${pctOf(x.n, tot)}%`, tone: x.r <= 2 ? 'down' : undefined }))}
            unit="건"
          />
          {(() => {
            // 손볼 일: 1 · 2점이 몇 건, 몇 % 인가 (평균만 보면 늦게 안다)
            const low = dist.filter((x) => x.r <= 2).reduce((a, x) => a + x.n, 0);
            return (
              <p className="tb-mkt-rest">
                낮은 별점(1 · 2점) <b className={low ? 'tb-mkt-bad' : undefined}>{n0(low)}건</b> · 전체의 {pctOf(low, tot)}%
              </p>
            );
          })()}
        </div>
        <div>
          <h3 className="tb-mkt-h3">달마다 평균 별점</h3>
          <div className="tb-mkt-ro">
            <span className="tb-readout">
              <span>{`${byM[i]?.k.slice(0, 4)}년 ${pts[i]?.label}`}</span>
              <b>{pts[i]?.v == null ? '—' : pts[i].v!.toFixed(2)}</b>
              <span>리뷰 {n0(byM[i]?.n ?? 0)}건</span>
            </span>
          </div>
          <MktLine points={pts} name="평균 별점" unit="점" sel={i} onSel={setSel} height={232} smooth={false} format={(v) => `${v.toFixed(2)}점`} formatAxis={(v) => v.toFixed(1)} />
        </div>
      </div>
    </>
  );
}

/* ---------- 매장별: 이름 · 방문자 리뷰 · 별점 · 기간 막대 · 30일 반응 · 답글 ---------- */
function StoreRows({
  S,
  perOf,
  g,
  unit,
  sel,
  onPick,
}: {
  S: Store[];
  perOf: (id: string) => MktStoreRow | undefined;
  g: Growth | null;
  unit: Unit;
  sel: string;
  onPick: (id: string) => void;
}) {
  const [sort, setSort] = useState<Sort>('new');
  const [open, setOpen] = useState(false);
  const keys = periodKeys(unit, 8);
  const mxNew = Math.max(1, ...S.map((s) => perOf(s.id)?.new30 ?? 0));
  const L = [...S].sort((a, b) => {
    const pa = perOf(a.id);
    const pb = perOf(b.id);
    if (sort === 'neg') return (pb?.neg ?? 0) - (pa?.neg ?? 0);
    if (sort === 'todo') return (pb?.todo ?? 0) - (pa?.todo ?? 0);
    if (sort === 'low') return (pa?.rating ?? 9) - (pb?.rating ?? 9);
    return (pb?.new30 ?? 0) - (pa?.new30 ?? 0);
  });
  const u = UN[unit];
  return (
    <TbPanel
      title="매장별"
      note={sel ? '고른 매장을 다시 누르면 전체로 돌아가요' : '매장 이름을 누르면 그 매장만 봐요'}
      actions={<MktSeg label="줄 세우기" items={SORTS} value={sort} onChange={setSort} />}
    >
      <div className="tb-mkt-st" role="table" aria-label="매장별 네이버 리뷰">
        <div className="tb-mkt-st-h" role="row">
          <span role="columnheader">매장</span>
          <span role="columnheader" className="r">
            방문자 리뷰
          </span>
          <span role="columnheader" className="r">
            별점
          </span>
          <span role="columnheader">{u.per} 새 리뷰</span>
          <span role="columnheader">30일 새 리뷰 · 부정</span>
          <span role="columnheader" className="r">
            답글
          </span>
          <span role="columnheader">
            <span className="tb-sr">플레이스 열기</span>
          </span>
        </div>
        {L.map((s) => {
          const p = perOf(s.id);
          const mb = keys.map((k) => {
            const v = cntOf(g, s.id, k);
            return v.text + v.short;
          });
          const mbx = Math.max(1, ...mb);
          const neg = p?.neg ?? 0;
          const n30 = p?.new30 ?? 0;
          const name = storeShort(s.name);
          return (
            <div key={s.id} className={`tb-mkt-st-r ${sel === s.id ? 'is-on' : ''}`} role="row">
              <span role="cell">
                <button
                  type="button"
                  className="tb-mkt-nm"
                  aria-pressed={sel === s.id}
                  onClick={() => {
                    onPick(s.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                >
                  <b>{name}</b>
                  <span>최근 리뷰 {p?.latest ? md(p.latest) : '—'}</span>
                </button>
              </span>
              <span role="cell" className="tb-mkt-c2" data-k="방문자 리뷰">
                <b>{n0(p?.visitorReviews)}</b>
                <span>
                  7일 <Gain v={p?.d7 ?? null} />
                </span>
              </span>
              <span role="cell" className="r" data-k="별점">
                {p?.rating == null ? <span className="tb-mkt-off">비공개</span> : fmtR(p.rating)}
              </span>
              {mb.some((v) => v > 0) ? (
                <span role="cell" className="tb-mkt-mb" title={`${u.per} 새 리뷰: ${keys.map((k, i) => `${perLabel(k, unit)} ${mb[i]}`).join(' · ')}`}>
                  <span className="k" aria-hidden="true">
                    {mb.map((v, i) => (
                      <i key={keys[i]} className={i === mb.length - 1 ? 'is-p' : i === mb.length - 2 ? 'is-last' : undefined} style={{ height: `${Math.max(2, Math.round((v / mbx) * 24))}px` }} />
                    ))}
                  </span>
                  <b>{n0(mb[mb.length - 2] ?? 0)}</b>
                  <span className="tb-sr">{u.prev}</span>
                </span>
              ) : (
                <span role="cell" className="tb-mkt-off">
                  {g === null ? '' : '아직 들어온 리뷰 없음'}
                </span>
              )}
              <span role="cell" className="tb-mkt-rx" data-k="30일 새 리뷰">
                <span className="tb-mkt-bar" aria-hidden="true">
                  {neg ? <i className="is-down" style={{ width: `${((neg / mxNew) * 100).toFixed(1)}%` }} /> : null}
                  <i className="is-mute" style={{ width: `${(((n30 - neg) / mxNew) * 100).toFixed(1)}%` }} />
                </span>
                <span>
                  {n0(n30)}건 · <span className={neg ? 'tb-mkt-bad' : undefined}>부정 {n0(neg)}</span>
                </span>
              </span>
              <span role="cell" className="tb-mkt-c2" data-k="답글">
                <b className={(p?.todo ?? 0) >= 10 ? 'tb-mkt-warn' : undefined}>필요 {n0(p?.todo ?? 0)}</b>
                <span>답글률 {p?.replyRate == null ? '—' : `${p.replyRate}%`}</span>
              </span>
              <span role="cell">
                <ExtLink href={placeUrl(s)} label={`${name} 네이버 플레이스 열기`} />
              </span>
            </div>
          );
        })}
      </div>
      {open ? <StoreTable S={S} perOf={perOf} g={g} unit={unit} /> : null}
      <MktMore open={open} onToggle={() => setOpen((v) => !v)}>
        매장별 숫자 표 {open ? '접기' : '펼쳐 보기'}
      </MktMore>
    </TbPanel>
  );
}

/* 매장별 숫자 표 (펼친 뒤): 기존 화면의 열 그대로 + 기간별 새 리뷰 */
function StoreTable({ S, perOf, g, unit }: { S: Store[]; perOf: (id: string) => MktStoreRow | undefined; g: Growth | null; unit: Unit }) {
  const cols = periodKeys(unit, 6);
  const u = UN[unit];
  return (
    <div className="tb-mkt-tw">
      <div className="tb-tw">
        <table className="tb-table tb-table-mx">
          <thead>
            <tr>
              <th className="l pin-l">매장</th>
              <th>방문자 리뷰</th>
              <th>오늘</th>
              <th>7일</th>
              <th>블로그</th>
              <th>별점</th>
              <th>새 리뷰 7일</th>
              <th>30일</th>
              <th>긍정</th>
              <th>부정</th>
              <th>답글률</th>
              <th>수집 리뷰</th>
              <th>답글 미게시</th>
              <th>최근 리뷰</th>
            </tr>
          </thead>
          <tbody>
            {S.map((s) => {
              const p = perOf(s.id);
              return (
                <tr key={s.id}>
                  <td className="l pin-l">{storeShort(s.name)}</td>
                  <td className="b">{n0(p?.visitorReviews)}</td>
                  <td>{p?.today == null ? '—' : p.today > 0 ? `+${p.today}` : p.today}</td>
                  <td>{p?.d7 == null ? '—' : p.d7 > 0 ? `+${p.d7}` : p.d7}</td>
                  <td>{n0(p?.blogReviews)}</td>
                  <td>{p?.rating == null ? '비공개' : fmtR(p.rating)}</td>
                  <td>{n0(p?.new7 ?? 0)}</td>
                  <td>{n0(p?.new30 ?? 0)}</td>
                  <td>{n0(p?.pos ?? 0)}</td>
                  <td>{n0(p?.neg ?? 0)}</td>
                  <td>{p?.replyRate == null ? '—' : `${p.replyRate}%`}</td>
                  <td>{n0(p?.total ?? 0)}</td>
                  <td>{n0(p ? p.total - p.posted : 0)}</td>
                  <td>{p?.latest ? md(p.latest) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h3 className="tb-mkt-h3" style={{ marginTop: 24 }}>
        {u.per} 새 리뷰 (마지막 칸은 진행 중)
      </h3>
      <div className="tb-tw">
        <table className="tb-table tb-table-mx">
          <thead>
            <tr>
              <th className="l pin-l">매장</th>
              {cols.map((k, i) => (
                <th key={k} className={i === cols.length - 1 ? 'now' : undefined}>
                  {perLabel(k, unit)}
                </th>
              ))}
              <th>{u.prev} 증감</th>
            </tr>
          </thead>
          <tbody>
            {S.map((s) => {
              const v = cols.map((k) => {
                const c = cntOf(g, s.id, k);
                return c.text + c.short;
              });
              const dd = (v[v.length - 2] ?? 0) - (v[v.length - 3] ?? 0);
              return (
                <tr key={s.id}>
                  <td className="l pin-l">{storeShort(s.name)}</td>
                  {v.map((x, i) => (
                    <td key={cols[i]} className={i === v.length - 1 ? 'now' : undefined}>
                      {n0(x)}
                    </td>
                  ))}
                  <td className={dd > 0 ? 'tb-up' : dd < 0 ? 'tb-down' : undefined}>{dd > 0 ? `+${dd}` : dd}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- AI 리뷰 분석: 요약 · 반응 나눔 · 주제 · 칭찬 / 불만 / 해 볼 일 ---------- */
function AiPanel({ storeId, name }: { storeId: string; name?: string }) {
  const [d, setD] = useState<{ data: ReviewAi | null; running: boolean } | null>(null);
  const q = storeId ? `?storeId=${storeId}` : '';
  const load = useCallback(() => {
    api<{ data: ReviewAi | null; running: boolean }>(`mkt/review-analysis${q}`)
      .then(setD)
      .catch(() => setD({ data: null, running: false }));
  }, [q]);
  useEffect(() => {
    setD(null);
    load();
  }, [load]);
  // 만드는 중이면 5초마다 다시 읽는다
  useEffect(() => {
    if (!d?.running) return;
    const t = setTimeout(load, 5000);
    return () => clearTimeout(t);
  }, [d, load]);
  const start = async () => {
    try {
      await api('mkt/review-analysis', { method: 'POST', body: storeId ? { storeId } : {} });
      toast('AI 가 리뷰를 읽고 있어요. 1~2분 걸려요');
      setD((x) => ({ data: x?.data ?? null, running: true }));
      setTimeout(load, 3000);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const a = d?.data;
  const st = a?.stats;
  // 주제: 많은 여섯은 막대로, 그다음 넷까지는 아래 한 줄 글로 (기존 화면처럼 열 개까지 보인다)
  const allTopics = st ? Object.entries(st.topics).sort((x, y) => y[1][0] - x[1][0]) : [];
  const topics = allTopics.slice(0, 6);
  const restTopics = allTopics.slice(6, 10);
  const parts = st
    ? ([
        ['pos', '긍정', st.pos],
        ['mix', '아쉬움', st.mix],
        ['neg', '부정', st.neg],
        ['neu', '중립', st.neu],
      ] as const)
    : [];
  const when = a ? new Date(a.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <TbPanel
      title="AI 리뷰 분석"
      note={a ? `${name ?? '전체 매장'} · 최근 ${a.days}일 리뷰 ${n0(a.total)}건 · ${when} 분석` : (name ?? '전체 매장')}
      actions={
        <button type="button" className="tb-btn" disabled={!d || d.running} onClick={() => void start()}>
          <Icon name="ai" size={16} />
          {d?.running ? '분석하는 중…' : a ? '다시 분석' : '지금 분석'}
        </button>
      }
    >
      {!d ? (
        <SkList rows={3} avatar={false} title={false} card={false} />
      ) : !a ? (
        <MktEmpty head={d.running ? 'AI 가 리뷰를 읽고 있어요' : '아직 분석이 없어요'}>
          {d.running ? '1~2분 걸려요. 끝나면 여기에 바로 보여 줘요.' : '[지금 분석]을 누르거나, 내일 아침 6시 30분에 자동으로 만들어져요.'}
        </MktEmpty>
      ) : (
        <>
          <div className="tb-mkt-ai">
            <div>
              <p className="tb-mkt-sum">{a.summary}</p>
              {st && st.n > 0 ? (
                <>
                  <div className="tb-mkt-sent" role="img" aria-label={parts.map(([, l, v]) => `${l} ${pctOf(v, st.n)}%`).join(', ')}>
                    {parts
                      .filter(([, , v]) => v > 0)
                      .map(([k, l, v]) => (
                        <span key={k} className={k} style={{ flexGrow: v }} title={`${l} ${v}건`}>
                          {pctOf(v, st.n) >= 8 ? `${l} ${pctOf(v, st.n)}%` : ''}
                        </span>
                      ))}
                  </div>
                  <ul className="tb-mkt-sentk">
                    {parts.map(([k, l, v]) => (
                      <li key={k}>
                        {l} <b>{n0(v)}</b>건
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </div>
            <div>
              <h3 className="tb-mkt-h3">많이 나온 주제 · 빨강은 불만</h3>
              {topics.length ? (
                <MktBars
                  label="주제별 언급"
                  rows={topics.map(([t, [n, bad]]) => ({ k: t, name: t, v: n, neg: bad, sub: bad ? <span className="tb-mkt-bad">불만 {bad}</span> : '불만 0', title: `언급 ${n}건 · 불만 ${bad}건` }))}
                  unit="건"
                />
              ) : (
                <p className="tb-mkt-note">주제를 뽑을 만큼 리뷰가 없어요.</p>
              )}
              {restTopics.length ? (
                <p className="tb-mkt-rest">
                  그 밖에{' '}
                  {restTopics.map(([t, [n, bad]], i) => (
                    <span key={t} title={`언급 ${n}건 · 불만 ${bad}건`}>
                      {i ? ' · ' : ''}
                      {t} {n0(n)}
                      {bad ? <em> (불만 {n0(bad)})</em> : null}
                    </span>
                  ))}
                </p>
              ) : null}
            </div>
          </div>
          <div className="tb-mkt-ai3">
            <div>
              <h3>칭찬</h3>
              <ul className="tb-mkt-ul">{a.praise.length ? a.praise.map((x) => <li key={x}>{x}</li>) : <li>—</li>}</ul>
            </div>
            <div>
              <h3>불만 · 아쉬움</h3>
              <ul className="tb-mkt-ul">
                {a.complaints.length ? (
                  a.complaints.map((x) => (
                    <li key={x.text}>
                      {x.text}
                      {x.n ? <span>{x.n}건</span> : null}
                    </li>
                  ))
                ) : (
                  <li>반복되는 불만이 없어요</li>
                )}
              </ul>
            </div>
            <div>
              <h3>해 볼 일</h3>
              <ul className="tb-mkt-ul">{a.actions.length ? a.actions.map((x) => <li key={x}>{x}</li>) : <li>—</li>}</ul>
            </div>
          </div>
        </>
      )}
    </TbPanel>
  );
}

/* ---------- 리뷰 읽기: 최근 · 부정 · 긍정 · 중립 ---------- */
type Pick = 'recent' | 'neg' | 'pos' | 'neu';
/** 리뷰 본문에서 걸린 표현을 색으로 (기존 Hi 와 같은 규칙, 2차 색) */
function Marked({ t, pos, neg }: { t: string; pos: string[]; neg: string[] }) {
  const words = [...pos.map((w) => [w, 'tb-mkt-hl-p'] as const), ...neg.map((w) => [w, 'tb-mkt-hl-n'] as const)];
  if (!words.length) return <>{t}</>;
  const re = new RegExp(`(${words.map(([w]) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return (
    <>
      {t.split(re).map((p, i) => {
        const w = words.find(([x]) => x === p);
        return w ? (
          <b key={i} className={w[1]}>
            {p}
          </b>
        ) : (
          <span key={i}>{p}</span>
        );
      })}
    </>
  );
}
function ReviewsPanel({ items, S, scope, go }: { items: InboxItem[] | null; S: Store[]; scope: string; go: (k: string) => void }) {
  const [pick, setPick] = useState<Pick>('neg');
  const [more, setMore] = useState(false);
  const L = items ?? [];
  const by = (k: Pick) => (k === 'recent' ? L : L.filter((x) => x.sent === k));
  const list = by(pick);
  const shown = list.slice(0, more ? 60 : 6);
  const sname = (id: string | null) => {
    const s = S.find((x) => x.id === id);
    return s ? storeShort(s.name) : '';
  };
  const NOTE: Record<Pick, string> = {
    recent: '수집한 순서 그대로, 가장 최근 리뷰부터예요.',
    neg: '부정 표현이 들어 있거나 별점 3점 이하인 리뷰예요. 빨간 글자가 걸린 표현이에요.',
    pos: '긍정 표현(맛있 · 친절 · 깔끔 등)이 들어 있는 리뷰예요. 초록 글자가 걸린 표현이에요.',
    neu: '긍정 · 부정 표현이 없는 짧은 리뷰예요.',
  };
  return (
    <TbPanel
      title="리뷰 읽기"
      note={`${scope} · 최근 수집 리뷰 ${n0(L.length)}건`}
      actions={
        <>
          <MktSeg
            label="리뷰 고르기"
            items={[
              ['neg', `부정 ${by('neg').length}`],
              ['pos', `긍정 ${by('pos').length}`],
              ['neu', `중립 · 기타 ${by('neu').length}`],
              ['recent', '최근'],
            ]}
            value={pick}
            onChange={(k) => {
              setPick(k);
              setMore(false);
            }}
          />
          <button type="button" className="tb-btn tb-btn-text" onClick={() => go('reply')}>
            답글 관리로
            <Icon name="chevR" size={16} />
          </button>
        </>
      }
    >
      <p className="tb-mkt-note">{NOTE[pick]}</p>
      {items === null ? (
        <SkList rows={4} avatar={false} title={false} card={false} />
      ) : list.length ? (
        <ul className="tb-mkt-rv">
          {shown.map((x) => (
            <li key={x.id}>
              <div className="m">
                <b>{sname(x.storeId)}</b>
                <span>{x.author ?? '익명'}</span>
                {x.rating ? <span>{x.rating}점</span> : null}
                <span>{x.at ? md(new Date(new Date(x.at).getTime() + 9 * 3600e3).toISOString().slice(0, 10)) : ''}</span>
                {x.replyStatus === 'posted' ? <span className="tb-tag">답글 있음</span> : <span className="tb-tag tb-tag-warn">답글 필요</span>}
              </div>
              <p>
                <Marked t={x.body} pos={x.pos} neg={x.neg} />
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <MktEmpty head={pick === 'neg' ? '부정 리뷰가 없어요' : '해당 리뷰가 없어요'} />
      )}
      {list.length > 6 ? (
        <MktMore open={more} onToggle={() => setMore((v) => !v)}>
          {more ? '6건만 보기' : `${Math.min(60, list.length) - 6}건 더 보기`}
        </MktMore>
      ) : null}
    </TbPanel>
  );
}

/* ---------- 반응 흐름: 기간마다 리뷰 수와 부정 몫 + 좋았던 말 · 아쉬웠던 말 ---------- */
function ReactionPanel({ items, scope }: { items: InboxItem[] | null; scope: string }) {
  const [mode, setMode] = useState<'day' | 'month' | 'year'>('month');
  const L = items ?? [];
  const kst = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10) : '');
  const keyOf = (d: string) => (mode === 'day' ? d : mode === 'month' ? d.slice(0, 7) : d.slice(0, 4));
  const B = new Map<string, { n: number; neg: number }>();
  for (const x of L) {
    const d = kst(x.at);
    if (!d) continue;
    const k = keyOf(d);
    const v = B.get(k) ?? { n: 0, neg: 0 };
    v.n++;
    if (x.sent === 'neg') v.neg++;
    B.set(k, v);
  }
  const td = today();
  let keys: string[];
  if (mode === 'day') keys = Array.from({ length: 30 }, (_, i) => addDays(td, i - 29));
  else if (mode === 'month')
    keys = Array.from({ length: 12 }, (_, i) => {
      const [y, m] = td.slice(0, 7).split('-').map(Number);
      const t = y * 12 + (m - 1) - (11 - i);
      return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
    });
  else keys = [...B.keys()].sort().slice(-8);
  // 수집 리뷰가 시작되기 전 빈 기간은 앞에서 잘라 낸다 (막대가 4개보다 적어지지는 않게)
  if (mode !== 'year') {
    const first = keys.findIndex((k) => (B.get(k)?.n ?? 0) > 0);
    if (first > 0) keys = keys.slice(Math.min(first, Math.max(0, keys.length - 4)));
  }
  const lab = (k: string) => (mode === 'day' ? md(k) : mode === 'month' ? `${Number(k.slice(5))}월` : `${k}년`);
  const bars: PBar[] = keys.map((k, i) => {
    const v = B.get(k) ?? { n: 0, neg: 0 };
    return {
      key: k,
      label: lab(k),
      total: v.n,
      parts: [
        { cls: 'o', v: v.n - v.neg },
        { cls: 'n', v: v.neg },
      ],
      now: i === keys.length - 1,
      d: v.n ? `${pctOf(v.neg, v.n)}%` : '—',
      dCls: v.n && v.neg / v.n >= 0.2 ? 'tb-down' : '',
      title: `${lab(k)}: 리뷰 ${v.n}건 · 부정 ${v.neg}건`,
    };
  });
  const posW = new Map<string, number>();
  const negW = new Map<string, number>();
  for (const x of L) {
    for (const w of x.pos) posW.set(w, (posW.get(w) ?? 0) + 1);
    for (const w of x.neg) negW.set(w, (negW.get(w) ?? 0) + 1);
  }
  const topW = (m: Map<string, number>) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([w, n]) => ({ k: w, name: w, v: n }));
  return (
    <TbPanel
      title="리뷰 반응 흐름"
      note={`${scope} · 최근 수집 리뷰 ${n0(L.length)}건 기준`}
      actions={
        <MktSeg
          label="묶는 단위"
          items={[
            ['day', '일별'],
            ['month', '월별'],
            ['year', '연도별'],
          ]}
          value={mode}
          onChange={setMode}
        />
      }
    >
      {items === null ? (
        <SkList rows={4} avatar={false} title={false} card={false} />
      ) : !L.length ? (
        <MktEmpty head="아직 수집된 리뷰가 없어요">위 [리뷰 붙여넣기]로 넣을 수 있어요.</MktEmpty>
      ) : (
        <div className="tb-mkt-fx">
          <div>
            <h3 className="tb-mkt-h3">{mode === 'day' ? '최근 30일' : mode === 'month' ? '달마다' : '해마다'} 리뷰 수 · 부정 몫</h3>
            <PeriodBars bars={bars} label="기간별 리뷰 수와 부정 리뷰" small dense={mode === 'day'} />
            <div className="tb-legend tb-mkt-legend">
              <span>
                <i className="tb-sw tb-mkt-sw-n" />
                부정 리뷰
              </span>
              <span>
                <i className="tb-sw tb-mkt-sw-o" />그 밖의 리뷰
              </span>
              {mode !== 'day' ? <span>막대 아래 % = 그 기간 리뷰 중 부정 몫</span> : <span>막대에 올리면 숫자가 보여요</span>}
            </div>
          </div>
          <div>
            <h3>좋았던 말</h3>
            {posW.size ? <MktBars label="좋았던 말" rows={topW(posW).map((r) => ({ ...r, tone: 'up' as const }))} unit="번" /> : <p className="tb-mkt-note">—</p>}
          </div>
          <div>
            <h3>아쉬웠던 말</h3>
            {negW.size ? <MktBars label="아쉬웠던 말" rows={topW(negW).map((r) => ({ ...r, tone: 'down' as const }))} unit="번" /> : <p className="tb-mkt-note">반복되는 아쉬운 말이 없어요</p>}
          </div>
        </div>
      )}
    </TbPanel>
  );
}

/* ---------- 네이버 리뷰 수 흐름 (네이버에 보이는 누적 숫자) + 날짜별 표 ---------- */
function CountPanel({ P, scope }: { P: MktStoreRow[]; scope: string }) {
  const [metric, setMetric] = useState<'v' | 'b'>('v');
  const [mode, setMode] = useState<Mode>('day');
  const [open, setOpen] = useState(false);
  const byDate = new Map<string, { v: number; b: number }>();
  for (const p of P)
    for (const x of p.series) {
      const o = byDate.get(x.date) ?? { v: 0, b: 0 };
      o.v += x.visitorReviews ?? 0;
      o.b += x.blogReviews ?? 0;
      byDate.set(x.date, o);
    }
  const rows = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  return (
    <TbPanel>
      <MktFlow
        title="네이버 리뷰 수"
        note={`${scope} · 네이버에 보이는 누적 숫자`}
        metrics={[
          ['v', '방문자 리뷰'],
          ['b', '블로그 리뷰'],
        ]}
        metric={metric}
        onMetric={setMetric}
        mode={mode}
        onMode={setMode}
        at={(dt) => byDate.get(dt)?.[metric] ?? null}
        unit="건"
        height={216}
      />
      {open ? (
        <div className="tb-mkt-tw">
          {rows.length ? (
            <div className="tb-tw">
              <table className="tb-table">
                <thead>
                  <tr>
                    <th className="l">날짜</th>
                    <th>방문자 리뷰</th>
                    <th>앞 날짜보다</th>
                    <th>블로그 리뷰</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(([dt, v], i) => (
                    <tr key={dt}>
                      <td className="l">{md(dt)}</td>
                      <td className="b">{n0(v.v)}</td>
                      <td>{rows[i + 1] ? `+${n0(v.v - rows[i + 1][1].v)}` : '—'}</td>
                      <td>{n0(v.b)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <MktEmpty head="아직 쌓인 날짜가 없어요" />
          )}
        </div>
      ) : null}
      <MktMore open={open} onToggle={() => setOpen((v) => !v)}>
        날짜별 표 {open ? '접기' : '펼쳐 보기'}
      </MktMore>
    </TbPanel>
  );
}
