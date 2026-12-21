'use client';

import { useState } from 'react';
import { Icon, SkKpis, SkTable, SkWrap, TbPanel } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { OrderN } from './order-n';
import {
  DOW,
  ST_GROUP,
  addDays,
  dayL,
  dow,
  fmt,
  hhmm,
  hourL,
  inGroup,
  isDead,
  isIn,
  manW,
  md,
  openStores,
  prepStores,
  remainOf,
  sum,
  useTick,
  type Cutoff,
  type Order,
  type StGroup,
  type Store,
} from './data';

/* =====================================================================
 * 오늘 발주 2차: "마감까지 얼마 남았고, 어느 매장이 아직 안 했나"를 먼저.
 *   ① 윗부분 왼쪽: 마감까지 남은 시간(큰 숫자) · 매장 진행 막대(발주함 · 저장만 · 반려/취소 · 아직)
 *                  · 들어온 발주 · 확정 기다리는 발주 · 배송일. 마감 뒤에는 발주한 매장 수가 큰 숫자
 *      윗부분 오른쪽 (선택지 logi_today): A 아직 안 한 매장(할 일) · B 매장 판 · C 최근 7일
 *   ② 오늘 들어온 발주: 상태 칩으로 거르고, 줄마다 확정 · 출고 · 배송 완료 · 반려 · 대리 취소
 *   ③ 출고 합계: 품목별 수량 (반려 · 취소 · 저장만은 빼고)
 * 매장 상태: 들어온 발주가 있으면 '발주함', 저장만 했으면 '저장만', 반려 · 취소만 있으면 '반려됨' · '취소함', 없으면 '아직'.
 * 오픈 준비 매장은 발주를 받지 않으니 셈에서 빼고 맨 아래에 따로 적는다.
 * ===================================================================== */

type SS = 'none' | 'draft' | 'rej' | 'cancel' | 'in';
const S_LABEL: Record<SS, string> = { none: '아직', draft: '저장만', rej: '반려됨', cancel: '취소함', in: '발주함' };
/** 색 (진행 막대와 같다): 발주함 초록 · 저장만 주황(넣기만 하면 되는데 안 넣음) · 반려됨 · 취소함 빨강(내일 배송이 없다) · 아직 회색 */
const S_TONE: Record<SS, string> = { none: '', draft: 'is-warn', rej: 'is-risk', cancel: 'is-risk', in: 'is-ok' };
/** 마감 뒤에는 '아직'이 아니라 '안 함' */
const sLabel = (st: SS, open: boolean) => (st === 'none' && !open ? '안 함' : S_LABEL[st]);
const S_ORDER: SS[] = ['none', 'draft', 'rej', 'cancel', 'in'];

function model(orders: Order[], cutoff: Cutoff, stores: Store[]) {
  const today = cutoff.today;
  const os = orders.filter((o) => o.orderDate === today);
  const days7 = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const from14 = addDays(today, -14);
  const rows = openStores(stores).map((s) => {
    const mine = os.filter((o) => o.storeId === s.id);
    const inn = mine.filter(isIn);
    const draft = mine.filter((o) => o.status === 'DRAFT');
    const dead = mine.filter(isDead);
    const st: SS = inn.length ? 'in' : draft.length ? 'draft' : dead.some((o) => o.status === 'REJECTED') ? 'rej' : dead.length ? 'cancel' : 'none';
    const past = orders.filter((o) => o.storeId === s.id && o.orderDate < today && isIn(o));
    const last = past.reduce<string | null>((a, o) => (!a || o.orderDate > a ? o.orderDate : a), null);
    const d14 = new Set(past.filter((o) => o.orderDate >= from14).map((o) => o.orderDate)).size;
    const week = days7.map((d) => {
      const x = orders.filter((o) => o.storeId === s.id && o.orderDate === d);
      return x.some(isIn) ? 'in' : x.some((o) => o.status === 'DRAFT') ? 'draft' : x.length ? 'dead' : 'no';
    });
    return { s, st, mine, inn, draft, dead, last, d14, week };
  });
  // 급한 순: 아직 → 저장만 → 반려됨 → 취소함 → 발주함. '아직'은 마지막 발주가 오래된 매장부터
  rows.sort((a, b) => S_ORDER.indexOf(a.st) - S_ORDER.indexOf(b.st) || (a.st === 'none' ? (a.last ?? '').localeCompare(b.last ?? '') : 0));
  const cnt = (st: SS) => rows.filter((r) => r.st === st).length;
  const live = os.filter(isIn);
  return {
    today,
    os,
    rows,
    days7,
    cnt,
    live,
    amt: sum(live.map((o) => o.total)),
    wait: os.filter((o) => o.status === 'SUBMITTED').length,
    prep: prepStores(stores),
  };
}
type M = ReturnType<typeof model>;
type Row = M['rows'][number];

const phoneOf = (r: Row) => r.s.ownerPhone || null;

/* ---------- 새로고침 (옛 배너의 새로고침) ---------- */
function Fresh({ at, onRefresh }: { at: number | null; onRefresh: () => void }) {
  return (
    <div className="tb-sec-a">
      {at ? <span className="tb-logi-at">{hhmm(new Date(at).toISOString())} 기준</span> : null}
      <button type="button" className="tb-btn tb-btn-text" onClick={onRefresh}>
        <Icon name="refresh" size={16} />
        새로고침
      </button>
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function TodayK({ m, cutoff, now, onWait }: { m: M; cutoff: Cutoff; now: number; onWait: () => void }) {
  const r = remainOf(cutoff.closeAt, now);
  const open = cutoff.open && !!r;
  const total = m.rows.length;
  const done = m.cnt('in');
  const parts: [string, string, number][] = [
    ['is-ok', '발주함', done],
    ['is-warn', '저장만', m.cnt('draft')],
    ['is-risk', '반려 · 취소', m.cnt('rej') + m.cnt('cancel')],
    ['', open ? '아직' : '안 함', m.cnt('none')],
  ];
  const h = cutoff.cutoffHour;
  return (
    <div className="tb-hero-k">
      {open && r ? (
        <>
          <p className="tb-hero-l">{hourL(h)} 마감까지</p>
          <p className="tb-hero-v">
            {r.h ? (
              <>
                {r.h}
                <span className="tb-u">시간</span>
              </>
            ) : null}
            {r.m}
            <span className="tb-u">분</span>
          </p>
          <p className="tb-hero-d">
            <span className="tb-lv is-ok">받는 중</span>
            <span>취소도 {h > 12 ? h - 12 : h}시 전까지 점주가 직접 해요</span>
          </p>
        </>
      ) : (
        <>
          <p className="tb-hero-l">오늘 {dayL(m.today)} 발주한 매장</p>
          <p className="tb-hero-v">
            {done}
            <span className="tb-u">/ {total}곳</span>
          </p>
          <p className="tb-hero-d">
            <span className="tb-lv">마감</span>
            <span>{hourL(h)}에 닫혔어요 · 내일 0시에 다시 열려요</span>
          </p>
        </>
      )}
      <div className="tb-lvbar" role="img" aria-label={parts.map(([, l, n]) => `${l} ${n}곳`).join(', ')}>
        {parts.map(([c, l, n]) => (n ? <i key={l} className={c} style={{ flexGrow: n }} /> : null))}
      </div>
      <p className="tb-lvbar-l">
        {parts
          .filter(([, , n]) => n)
          .map(([c, l, n]) => (
            <span key={l}>
              <i className={c} />
              {l} {n}
            </span>
          ))}
      </p>
      <dl className="tb-kv">
        {open ? (
          <div>
            <dt>발주한 매장</dt>
            <dd>
              {done} / {total}곳
            </dd>
          </div>
        ) : null}
        <div>
          <dt>들어온 발주</dt>
          <dd>
            <span>{m.live.length}건</span>
            {m.live.length ? manW(m.amt) : '없어요'}
          </dd>
        </div>
        <div>
          <dt>확정 기다리는 발주</dt>
          <dd>
            {m.wait ? (
              <button type="button" className="tb-link" onClick={onWait}>
                {m.wait}건 보기
              </button>
            ) : (
              '없어요'
            )}
          </dd>
        </div>
        <div>
          <dt>배송</dt>
          <dd>
            <span>발주 다음 날</span>
            {dayL(cutoff.deliveryDate)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 아직 안 한 매장 한 줄 설명 ---------- */
function why(r: Row, open: boolean) {
  if (r.st === 'none') {
    if (!open) return r.last ? `오늘 발주 없이 마감됐어요 · 마지막 발주 ${dayL(r.last)}` : '오늘 발주 없이 마감됐어요';
    return r.last ? `마지막 발주 ${dayL(r.last)} · 최근 2주 ${r.d14}번` : '최근 60일 발주가 없어요';
  }
  if (r.st === 'draft') return `${manW(sum(r.draft.map((o) => o.total)))} 저장만 하고 ${open ? '아직 안 넣었어요' : '넣지 않았어요'}`;
  if (r.st === 'rej') return r.dead.find((o) => o.status === 'REJECTED')?.hqNote ?? '본사가 반려했어요 · 다시 받아야 해요';
  if (r.st === 'cancel') return r.dead[0]?.hqNote ?? '점주가 취소했어요';
  return '';
}
const canProxy = (r: Row) => r.st === 'none' || r.st === 'rej' || r.st === 'cancel';

/* ---------- 오른쪽 A: 아직 안 한 매장 (할 일) ---------- */
/** 아침처럼 안 한 매장이 많으면 윗부분이 너무 길어진다: 급한 순 7곳 + '나머지 N곳 더 보기' */
const TODO_MAX = 8;
function Todo({ m, open, canWrite, onProxy, at, onRefresh }: Side) {
  const [all, setAll] = useState(false);
  const need = m.rows.filter((r) => r.st !== 'in');
  const done = m.rows.filter((r) => r.st === 'in');
  const cut = !all && need.length > TODO_MAX;
  const shown = cut ? need.slice(0, TODO_MAX - 1) : need;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>{open ? '아직 안 한 매장' : '오늘 발주 안 한 매장'}</h2>
        <p>{need.length ? `${need.length}곳 · ${open ? '마감 전에 넣어야 내일 받아요' : '내일 받을 발주가 없어요'}` : '없어요'}</p>
        <Fresh at={at} onRefresh={onRefresh} />
      </header>
      {need.length ? (
        <ul className="tb-logi-todo">
          {shown.map((r) => {
            const ph = phoneOf(r);
            return (
              <li key={r.s.id}>
                <span className={`tb-lv ${S_TONE[r.st]}`}>{sLabel(r.st, open)}</span>
                <div className="x">
                  <p className="t">
                    {storeShort(r.s.name)}
                    {r.s.ownerName ? <span>{r.s.ownerName} 점주</span> : null}
                  </p>
                  <p className="d">{why(r, open)}</p>
                </div>
                <div className="a">
                  {ph ? (
                    <a className="tb-btn" href={`tel:${ph}`} title={ph}>
                      전화
                    </a>
                  ) : null}
                  {canWrite && open && canProxy(r) ? (
                    <button type="button" className="tb-btn" onClick={() => onProxy(r.s.id)}>
                      대리 발주
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="tb-empty">모든 매장이 오늘 발주를 넣었어요</p>
      )}
      {need.length > TODO_MAX ? (
        <button type="button" className="tb-btn tb-btn-text tb-logi-more" onClick={() => setAll((v) => !v)}>
          {all ? '줄이기' : `나머지 ${need.length - shown.length}곳 더 보기`}
        </button>
      ) : null}
      {done.length ? (
        <p className="tb-logi-done">
          <b>발주 끝 {done.length}곳</b>
          {done.map((r) => storeShort(r.s.name)).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

/* ---------- 오른쪽 B: 매장 판 (매장마다 작은 칸) ---------- */
function Board({ m, open, canWrite, onProxy, at, onRefresh }: Side) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장 판</h2>
        <p>아직 안 한 매장부터</p>
        <Fresh at={at} onRefresh={onRefresh} />
      </header>
      <div className="tb-logi-board">
        {m.rows.map((r) => {
          const ph = phoneOf(r);
          const first = [...r.inn].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0];
          return (
            <div key={r.s.id} className={`tb-logi-bc is-${r.st}`}>
              <p className="n">
                <span>{storeShort(r.s.name)}</span>
                <span className={`tb-lv ${S_TONE[r.st]}`}>{sLabel(r.st, open)}</span>
              </p>
              {r.st === 'in' ? (
                <p className="s">
                  {manW(sum(r.inn.map((o) => o.total)))} · {first?.source === 'JETTE' ? '제때' : first ? hhmm(first.createdAt) : ''}
                </p>
              ) : r.st === 'draft' ? (
                <p className="s">{manW(sum(r.draft.map((o) => o.total)))} 저장만</p>
              ) : (
                <p className="s a">
                  {ph ? (
                    <a className="tb-link" href={`tel:${ph}`} title={ph}>
                      전화
                    </a>
                  ) : (
                    <span>{r.last ? `마지막 ${md(r.last)}` : '기록 없음'}</span>
                  )}
                  {canWrite && open && canProxy(r) ? (
                    <button type="button" className="tb-link" onClick={() => onProxy(r.s.id)}>
                      대리 발주
                    </button>
                  ) : null}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 오른쪽 C: 최근 7일 (매장 × 날짜) ---------- */
const WK_T: Record<string, string> = { in: '발주함', draft: '저장만', dead: '반려 · 취소', no: '없음' };
function Week({ m, open, canWrite, onProxy, at, onRefresh }: Side) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>최근 7일 발주</h2>
        <p>아직 안 한 매장부터 · 칸 하나 = 하루</p>
        <Fresh at={at} onRefresh={onRefresh} />
      </header>
      <div className="tb-logi-wk" role="table" aria-label="매장별 최근 7일 발주">
        <div className="tb-logi-wk-r is-h" role="row">
          <span role="columnheader">매장</span>
          {m.days7.map((d) => (
            <span key={d} role="columnheader" className={`${dow(d) === 0 || dow(d) === 6 ? 'we' : ''} ${d === m.today ? 'now' : ''}`}>
              {d === m.today ? '오늘' : Number(d.slice(8))}
              <em>{DOW[dow(d)]}</em>
            </span>
          ))}
          <span role="columnheader">오늘 상태</span>
        </div>
        {m.rows.map((r) => {
          const ph = phoneOf(r);
          return (
            <div key={r.s.id} className={`tb-logi-wk-r is-${r.st}`} role="row">
              <span role="rowheader" className="n">
                {storeShort(r.s.name)}
              </span>
              {r.week.map((x, i) => (
                <span key={m.days7[i]} role="cell" className={`c is-${x} ${i === 6 ? 'is-now' : ''}`} title={`${dayL(m.days7[i])} ${WK_T[x]}`}>
                  <i />
                </span>
              ))}
              <span role="cell" className="s">
                <span className={`tb-lv ${S_TONE[r.st]}`}>{sLabel(r.st, open)}</span>
                {r.st !== 'in' && ph ? (
                  <a className="tb-link" href={`tel:${ph}`} title={ph}>
                    전화
                  </a>
                ) : null}
                {r.st !== 'in' && canWrite && open && canProxy(r) ? (
                  <button type="button" className="tb-link" onClick={() => onProxy(r.s.id)}>
                    대리 발주
                  </button>
                ) : null}
              </span>
            </div>
          );
        })}
      </div>
      <p className="tb-legend tb-logi-wk-k">
        <span>
          <i className="tb-sw tb-logi-k-in" />
          발주함
        </span>
        <span>
          <i className="tb-sw tb-logi-k-draft" />
          저장만
        </span>
        <span>
          <i className="tb-sw tb-logi-k-dead" />
          반려 · 취소
        </span>
        <span>
          <i className="tb-sw tb-logi-k-no" />
          없음
        </span>
      </p>
    </div>
  );
}

type Side = { m: M; open: boolean; canWrite: boolean; onProxy: (id?: string) => void; at: number | null; onRefresh: () => void };

/* ---------- 오늘 들어온 발주 ---------- */
function List({ m, cutoff, canWrite, onChanged, onProxy, g, setG }: { m: M; cutoff: Cutoff; canWrite: boolean; onChanged: () => void; onProxy: (id?: string) => void; g: StGroup; setG: (g: StGroup) => void }) {
  const chips = ST_GROUP.map(([k, l]) => [k, l, m.os.filter((o) => inGroup(o, k)).length] as const).filter(([k, , n]) => k === 'all' || n || k === g);
  const L = m.os.filter((o) => inGroup(o, g));
  return (
    <TbPanel
      className="tb-logi-list"
      title="오늘 들어온 발주"
      note={`${dayL(m.today)} · 배송 ${dayL(cutoff.deliveryDate)}`}
      actions={
        canWrite ? (
          <button type="button" className="tb-btn" onClick={() => onProxy()}>
            본사 대리 발주
          </button>
        ) : null
      }
    >
      <div className="tb-rk-ctl">
        <div className="tb-chips" role="group" aria-label="상태로 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={g === k} onClick={() => setG(k)}>
              {l} {n}
            </button>
          ))}
        </div>
      </div>
      {L.length ? (
        <ul className="tb-logi-ol">
          {L.map((o) => (
            <OrderN key={o.id} o={o} canWrite={canWrite} cutoff={cutoff} onChanged={onChanged} />
          ))}
        </ul>
      ) : (
        <p className="tb-empty">{g === 'all' ? '아직 오늘 발주가 없어요' : '이 상태의 발주가 없어요'}</p>
      )}
    </TbPanel>
  );
}

/* ---------- 출고 합계 (품목별) ---------- */
function Picking({ m }: { m: M }) {
  const agg = new Map<string, { q: number; a: number; u: string | null }>();
  m.live.forEach((o) =>
    o.items.forEach((i) => {
      const x = agg.get(i.name) ?? { q: 0, a: 0, u: i.unit };
      x.q += i.qty;
      x.a += i.amount;
      agg.set(i.name, x);
    }),
  );
  const rows = [...agg.entries()].sort((a, b) => b[1].a - a[1].a);
  const mx = Math.max(1, ...rows.map((r) => r[1].a));
  return (
    <TbPanel title="출고 합계" note={`품목 ${rows.length}가지 · 반려 · 취소 · 저장만 한 발주는 빼고`}>
      {rows.length ? (
        <ul className="tb-logi-pick">
          {rows.map(([n, v]) => (
            <li key={n}>
              <span className="n">{n}</span>
              <span className="b">
                <i style={{ width: `${Math.max(2, (v.a / mx) * 100)}%` }} />
              </span>
              <span className="q">
                {fmt(v.q)}
                <em>{v.u ?? '개'}</em>
              </span>
              <span className="v">{manW(v.a)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">아직 출고할 품목이 없어요</p>
      )}
    </TbPanel>
  );
}

export function TodayN({
  orders,
  cutoff,
  stores,
  canWrite,
  err,
  at,
  onChanged,
  onRefresh,
  onProxy,
}: {
  orders: Order[] | null;
  cutoff: Cutoff | null;
  stores: Store[] | null;
  canWrite: boolean;
  err: string | null;
  at: number | null;
  onChanged: () => void;
  onRefresh: () => void;
  onProxy: (id?: string) => void;
}) {
  const v = useOption('logi_today');
  const now = useTick(30_000);
  const [g, setG] = useState<StGroup>('all');

  if (!orders || !cutoff || !stores) {
    if (err)
      return (
        <TbPanel title="오늘 발주">
          <p className="tb-empty">
            발주를 불러오지 못했어요 ({err}).{' '}
            <button type="button" className="tb-link" onClick={onRefresh}>
              다시 불러오기
            </button>
          </p>
        </TbPanel>
      );
    return (
      <SkWrap label="오늘 발주를 불러오는 중" className="sk-page">
        <SkKpis n={3} />
        <SkTable rows={6} cols={4} />
      </SkWrap>
    );
  }
  const m = model(orders, cutoff, stores);
  const open = cutoff.open && !!remainOf(cutoff.closeAt, now);
  const side: Side = { m, open, canWrite, onProxy, at, onRefresh };
  const showWait = () => {
    setG('wait');
    document.querySelector('.tb-logi-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  return (
    <div className="tb-stack tb-logi-today">
      <TbPanel className="tb-hero tb-logi-hero">
        <TodayK m={m} cutoff={cutoff} now={now} onWait={showWait} />
        {v === 'b' ? <Board {...side} /> : v === 'c' ? <Week {...side} /> : <Todo {...side} />}
      </TbPanel>
      <List m={m} cutoff={cutoff} canWrite={canWrite} onChanged={onChanged} onProxy={onProxy} g={g} setG={setG} />
      <Picking m={m} />
      <p className="tb-foot">
        마감 시각은 서버(한국 시간) 기준으로 지켜져요. 배송일은 발주 다음 날이에요.
        {m.prep.length ? ` 오픈 준비 ${m.prep.map((s) => storeShort(s.name)).join(' · ')}은 오픈한 뒤에 발주를 받아요.` : ''}
      </p>
    </div>
  );
}
