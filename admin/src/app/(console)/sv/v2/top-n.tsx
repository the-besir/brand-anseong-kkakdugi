'use client';

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useOption } from '@/design/options';
import { CATS, DUE_DAYS, LOW, WHY, itemOf, lvOf, type StoreRow, type SvM, type Why } from './model';
import type { SvCat, TplGroup } from '../sv-items';

/* =====================================================================
 * 윗부분: 왼쪽 = 챙길 매장 수(큰 숫자) · 이유별 막대 · 옛 숫자 칸 넷
 *         오른쪽 = 선택지 sv_top (A 매장 판 · B 점수 · 방문 지도 · C 영역별 약한 곳)
 * ===================================================================== */

const BAR: Why[] = ['low', 'late', 'due', 'open', 'ok'];

export function WhyTag({ why }: { why: Why }) {
  const [l, t] = WHY[why];
  return <span className={`tb-lv ${t ? `is-${t}` : ''} ${why === 'due' ? 'tb-sv-due' : ''}`}>{l}</span>;
}

export function SvK({ m }: { m: SvM }) {
  const parts = BAR.map((w) => [w, m.cnt[w]] as const);
  const k = m.kpi;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">챙길 매장</p>
      <p className="tb-hero-v">
        {m.need}
        <span className="tb-u">/ {m.live}곳</span>
      </p>
      <p className="tb-hero-d">
        <span>{m.need ? `점수가 낮거나 요청 기한이 지났거나 방문할 때가 됐어요` : `${m.live}곳 모두 기준 안에 있어요`}</span>
      </p>
      <div className="tb-sv-why" role="img" aria-label={parts.map(([w, n]) => `${WHY[w][0]} ${n}곳`).join(', ')}>
        {parts.map(([w, n]) => (n ? <i key={w} className={`w-${w}`} style={{ flexGrow: n }} /> : null))}
      </div>
      <p className="tb-sv-why-l">
        {parts
          .filter(([, n]) => n)
          .map(([w, n]) => (
            <span key={w}>
              <i className={`w-${w}`} />
              {WHY[w][0]} {n}
            </span>
          ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>남은 개선 요청</dt>
          <dd>
            {m.late ? <span className="is-down">기한 지남 {m.late}</span> : null}
            {m.acts.length}건
          </dd>
        </div>
        <div>
          <dt>이번 달 점검</dt>
          <dd>{k.thisMonth}회</dd>
        </div>
        <div>
          <dt>평균 점검 점수</dt>
          <dd>
            <span>매장별 최근</span>
            {k.avgScore != null ? `${k.avgScore}점` : '—'}
          </dd>
        </div>
        <div>
          <dt>{DUE_DAYS}일 넘게 점검 없는 매장</dt>
          <dd>{k.dueStores}곳</dd>
        </div>
      </dl>
    </div>
  );
}

/** 오른쪽: 선택지에 따라 */
export function SvTop({ m, tpl, onView, onForm }: { m: SvM; tpl: TplGroup[]; onView: (id: string) => void; onForm: (r: StoreRow) => void }) {
  const v = useOption('sv_top');
  const open = (r: StoreRow) => (r.last ? onView(r.last.id) : onForm(r));
  return v === 'b' ? <ScoreMap m={m} open={open} /> : v === 'c' ? <Cats m={m} tpl={tpl} open={open} /> : <Board m={m} open={open} />;
}

const Diff = ({ d }: { d: number | null }) =>
  d == null || d === 0 ? null : (
    <em className={d > 0 ? 'is-up' : 'is-down'}>
      {d > 0 ? '▲' : '▼'}
      {Math.abs(d)}
    </em>
  );

/* ---------- A 매장 판: 챙길 이유 순으로 매장마다 칸 하나 ---------- */
function Board({ m, open }: { m: SvM; open: (r: StoreRow) => void }) {
  const L = m.rows.filter((r) => r.why !== 'none');
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장 판</h2>
        <p>챙길 이유 순 · 누르면 최근 점검</p>
      </header>
      <div className="tb-sv-board">
        {L.map((r) => (
          <button key={r.storeId} type="button" className={`tb-sv-cell is-${r.why}`} onClick={() => open(r)}>
            <span className="h">
              <span className="n">{r.short}</span>
              <WhyTag why={r.why} />
            </span>
            <span className={`sc ${r.score != null ? `is-${lvOf(r.score)}` : ''}`}>
              {r.score ?? '—'}
              <small>점</small>
              <Diff d={r.diff} />
            </span>
            <span className="m">
              <span className={r.late ? 'is-late' : ''}>{r.acts.length ? `요청 ${r.acts.length}${r.late ? ` · 지남 ${r.late}` : ''}` : '요청 없음'}</span>
              <span className={r.due ? 'is-late' : ''}>{r.last ? `${r.last.daysAgo}일 전` : '점검 전'}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- B 점수 · 방문 지도: 가로 = 마지막 방문, 세로 = 점수 ---------- */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(Math.round(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
function ScoreMap({ m, open }: { m: SvM; open: (r: StoreRow) => void }) {
  const [ref, W] = useWidth();
  const L = m.rows.filter((r) => r.last && r.score != null);
  const H = 280;
  const pad = { l: 36, r: 16, t: 12, b: 32 };
  const maxD = Math.max(60, Math.ceil((Math.max(0, ...L.map((r) => r.last!.daysAgo)) + 6) / 15) * 15);
  const minS = Math.min(40, Math.floor(Math.min(100, ...L.map((r) => r.score!)) / 10) * 10);
  const iw = Math.max(0, W - pad.l - pad.r);
  const ih = H - pad.t - pad.b;
  const X = (d: number) => pad.l + (d / maxD) * iw;
  const Y = (s: number) => pad.t + ((100 - s) / (100 - minS)) * ih;
  // 이름표 자리: 오른쪽 → 왼쪽 → 위 → 아래. 겹치면 이름을 빼고 점만 (올리면 이름)
  const boxes: [number, number, number, number][] = L.map((r) => [X(r.last!.daysAgo) - 7, Y(r.score!) - 7, 14, 14]);
  // 구역 이름 자리도 먼저 잡아 둔다
  const dueT = `${DUE_DAYS}일 넘게 방문 없음`;
  const lowT = `${LOW}점 아래`;
  boxes.push([X(maxD) - 8 - dueT.length * 12, Y(LOW) - 24, dueT.length * 12, 18], [pad.l + 4, Y(minS) - 24, lowT.length * 10 + 8, 18]);
  const hit = (b: [number, number, number, number]) =>
    b[0] < pad.l || b[0] + b[2] > W - 4 || b[1] < 0 || b[1] + b[3] > pad.t + ih ||
    boxes.some((o) => b[0] < o[0] + o[2] && o[0] < b[0] + b[2] && b[1] < o[1] + o[3] && o[1] < b[1] + b[3]);
  const labels = new Map<string, { x: number; y: number; anchor: 'start' | 'end' | 'middle' }>();
  for (const r of L) {
    const cx = X(r.last!.daysAgo);
    const cy = Y(r.score!);
    const tw = r.short.length * 12 + 4;
    const tries: [number, number, number, 'start' | 'end' | 'middle'][] = [
      [cx + 10, cy - 9, cx + 10, 'start'],
      [cx - 10 - tw, cy - 9, cx - 10, 'end'],
      [cx - tw / 2, cy - 28, cx, 'middle'],
      [cx - tw / 2, cy + 10, cx, 'middle'],
      [cx + 6, cy - 26, cx + 6, 'start'],
      [cx + 6, cy + 8, cx + 6, 'start'],
      [cx - 6 - tw, cy - 26, cx - 6, 'end'],
      [cx - 6 - tw, cy + 8, cx - 6, 'end'],
    ];
    for (const [bx, by, tx, an] of tries) {
      const b: [number, number, number, number] = [bx, by, tw, 18];
      if (hit(b)) continue;
      boxes.push(b);
      labels.set(r.storeId, { x: tx, y: by + 13, anchor: an });
      break;
    }
  }
  const xt = Array.from({ length: maxD / 15 + 1 }, (_, i) => i * 15);
  const yt = Array.from({ length: (100 - minS) / 10 + 1 }, (_, i) => minS + i * 10);
  const key = (e: KeyboardEvent, r: StoreRow) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(r));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>점수 · 방문 지도</h2>
        <p>오른쪽 아래일수록 먼저 · 점을 누르면 최근 점검</p>
      </header>
      <div ref={ref} className="tb-sv-map">
        {W > 0 ? (
          <svg width={W} height={H} role="group" aria-label="매장별 최근 점수와 마지막 방문">
            <rect className="z-due" x={X(DUE_DAYS)} y={pad.t} width={Math.max(0, X(maxD) - X(DUE_DAYS))} height={ih} />
            <rect className="z-low" x={pad.l} y={Y(LOW)} width={iw} height={Y(minS) - Y(LOW)} />
            {yt.map((s) => (
              <g key={`y${s}`}>
                <line className="g" x1={pad.l} x2={pad.l + iw} y1={Y(s)} y2={Y(s)} />
                <text className="t" x={pad.l - 8} y={Y(s) + 4} textAnchor="end">
                  {s}
                </text>
              </g>
            ))}
            {xt.map((d) => (
              <text key={`x${d}`} className="t" x={X(d)} y={H - 10} textAnchor={d === 0 ? 'start' : 'middle'}>
                {d === 0 ? '오늘' : `${d}일`}
              </text>
            ))}
            <line className="k" x1={X(DUE_DAYS)} x2={X(DUE_DAYS)} y1={pad.t} y2={pad.t + ih} />
            <line className="k" x1={pad.l} x2={pad.l + iw} y1={Y(LOW)} y2={Y(LOW)} />
            <text className="zt" x={X(maxD) - 8} y={Y(LOW) - 10} textAnchor="end">
              {dueT}
            </text>
            <text className="zt is-low" x={pad.l + 8} y={Y(minS) - 10}>
              {lowT}
            </text>
            {L.map((r) => {
              const cx = X(r.last!.daysAgo);
              const cy = Y(r.score!);
              const lb = labels.get(r.storeId);
              return (
                <g
                  key={r.storeId}
                  className={`p is-${lvOf(r.score!)}`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${r.short} ${r.score}점, ${r.last!.daysAgo}일 전 방문, 개선 요청 ${r.acts.length}건`}
                  onClick={() => open(r)}
                  onKeyDown={(e) => key(e, r)}
                >
                  <title>{`${r.short} · ${r.score}점 · ${r.last!.daysAgo}일 전 · 요청 ${r.acts.length}건`}</title>
                  <circle cx={cx} cy={cy} r={r.acts.length ? 7 : 5} />
                  {lb ? (
                    <text className="n" x={lb.x} y={lb.y} textAnchor={lb.anchor}>
                      {r.short}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
        ) : null}
      </div>
      <p className="tb-legend tb-sv-map-k">
        <span><i className="tb-sw tb-sv-sw is-risk" />{LOW}점 아래</span>
        <span><i className="tb-sv-sw is-warn tb-sw" />{LOW}~84점</span>
        <span><i className="tb-sv-sw is-ok tb-sw" />85점 이상</span>
        <span>큰 점 = 남은 개선 요청 있음</span>
      </p>
    </div>
  );
}

/* ---------- C 영역별 약한 곳: 맛 · 서비스 · 청결 · 브랜드 평균과 가장 낮은 매장 ---------- */
function Cats({ m, tpl, open }: { m: SvM; tpl: TplGroup[]; open: (r: StoreRow) => void }) {
  const reqBy = (c: SvCat) => m.acts.filter((a) => itemOf(tpl, a.itemKey).cat === c).length;
  // 여러 매장에서 같이 남은 항목 (매장 수 많은 순, 2곳 이상만)
  const by = new Map<string, Set<string>>();
  for (const a of m.acts) by.set(a.itemKey, (by.get(a.itemKey) ?? new Set()).add(a.storeId));
  const top = [...by]
    .map(([k, st]) => [k, st.size] as const)
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>영역별 약한 곳</h2>
        <p>매장마다 최근 점검 평균 · 영역마다 가장 낮은 세 곳</p>
      </header>
      <div className="tb-sv-cats">
        {CATS.map(([c, name]) => {
          const avg = m.cat[c];
          const low = m.rows
            .filter((r) => r.last?.cat[c] != null)
            .sort((a, b) => a.last!.cat[c]! - b.last!.cat[c]!)
            .slice(0, 3);
          const n = reqBy(c);
          return (
            <div key={c} className="tb-sv-cat">
              <p className="h">{name}</p>
              <p className={`v ${avg != null ? `is-${lvOf(avg)}` : ''}`}>
                {avg ?? '—'}
                <small>점</small>
              </p>
              <p className="r">{n ? `남은 요청 ${n}건` : '남은 요청 없음'}</p>
              <ul>
                {low.map((r) => {
                  const v = r.last!.cat[c]!;
                  return (
                    <li key={r.storeId}>
                      <button type="button" onClick={() => open(r)}>
                        <span className="n">{r.short}</span>
                        <span className={`s is-${lvOf(v)}`}>{v}</span>
                        <span className="b" aria-hidden="true">
                          <i className={`is-${lvOf(v)}`} style={{ width: `${v}%` }} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
      {top.length ? (
        <p className="tb-sv-often">
          <b>남은 요청이 많은 항목</b>
          {top.map(([k, n]) => (
            <span key={k}>
              {itemOf(tpl, k).label} <em>{n}곳</em>
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
