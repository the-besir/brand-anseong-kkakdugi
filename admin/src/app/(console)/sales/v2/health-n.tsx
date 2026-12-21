'use client';

import { useState } from 'react';
import { SkKpis, SkCards, SkWrap, TbDelta, TbPanel, TbTag } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { man, sum, type SalesData } from '../sales-data';
import { healthModel, type HealthRow } from '../health';

/* =====================================================================
 * 매장 진단 2차: 월 · 연매출 2차와 같은 틀.
 *   ① 윗부분 왼쪽: 챙길 매장 수(큰 숫자) · 상태 막대 · 브랜드 기준 숫자
 *      윗부분 오른쪽: 매장 판 (매장마다 작은 칸)
 *   ② 매장별 진단: 점수 낮은 순. 이유 · 할 일은 있는 매장만 둘째 줄에
 * 점수 계산은 기존 health.tsx 의 healthModel 을 그대로 쓴다.
 * 오픈 준비 중인 매장은 기록이 없으니 진단에서 빼고 따로 적는다.
 * ===================================================================== */

type Lv = 'risk' | 'warn' | 'ok' | 'none';
const LV: Record<Lv, string> = { risk: '위험', warn: '주의', ok: '양호', none: '기록 없음' };
const lvOf = (r: HealthRow): Lv =>
  r.yoy == null && r.ratio == null && r.lastM == null && r.gap == null ? 'none' : r.score >= 85 ? 'ok' : r.score >= 65 ? 'warn' : 'risk';
const pctS = (v: number | null, d = 0) => {
  if (v == null) return '—';
  const r = Number((v * 100).toFixed(d));
  return `${r > 0 ? '+' : ''}${r === 0 ? (0).toFixed(d) : r.toFixed(d)}%`;
};
const gapS = (g: number | null) => (g == null ? '—' : g === 0 ? '오늘' : `${g}일 전`);

function model(data: SalesData) {
  const H = healthModel(data);
  if (!H) return undefined;
  const prep = H.R.filter((r) => r.s.status === 'PREPARING');
  const R = H.R.filter((r) => r.s.status !== 'PREPARING').map((r) => ({ ...r, lv: lvOf(r) }));
  const cnt = { risk: 0, warn: 0, ok: 0, none: 0 } as Record<Lv, number>;
  R.forEach((r) => cnt[r.lv]++);
  const c3 = sum(R.map((r) => r.c3)), p3 = sum(R.map((r) => r.p3));
  const range = `${Number(H.yms[0].slice(5))}~${Number(H.yms[2].slice(5))}월`;
  return { R, prep, cnt, avgR: H.avgR, yoy: p3 > 0 ? c3 / p3 - 1 : null, range };
}
type M = NonNullable<ReturnType<typeof model>>;
type Row = M['R'][number];

/* ---------- 윗부분 왼쪽 ---------- */
function HealthK({ m }: { m: M }) {
  const n = m.cnt.risk + m.cnt.warn;
  const has = m.R.filter((r) => r.lv !== 'none');
  const low = [...has].filter((r) => r.yoy != null).sort((a, b) => a.yoy! - b.yoy!)[0];
  const late = [...has].filter((r) => r.gap != null).sort((a, b) => b.gap! - a.gap!)[0];
  const parts: [Lv, number][] = (['risk', 'warn', 'ok', 'none'] as Lv[]).map((k) => [k, m.cnt[k]]);
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">{m.range} 챙길 매장</p>
      <p className="tb-hero-v">
        {n}
        <span className="tb-u">곳</span>
      </p>
      <p className="tb-hero-d">
        <span>{n ? `위험 ${m.cnt.risk}곳 · 주의 ${m.cnt.warn}곳` : `${m.R.length}개 매장 모두 기준 안에 있어요`}</span>
      </p>
      <div className="tb-lvbar" role="img" aria-label={parts.map(([k, v]) => `${LV[k]} ${v}곳`).join(', ')}>
        {parts.map(([k, v]) => (v ? <i key={k} className={`is-${k}`} style={{ flexGrow: v }} /> : null))}
      </div>
      <p className="tb-lvbar-l">
        {parts.filter(([, v]) => v).map(([k, v]) => (
          <span key={k}><i className={`is-${k}`} />{LV[k]} {v}</span>
        ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>같은 매장 3개월 전년 대비</dt>
          <dd><TbDelta v={m.yoy == null ? null : m.yoy * 100} /></dd>
        </div>
        <div>
          <dt>브랜드 평균 발주/매출</dt>
          <dd>{m.avgR == null ? '—' : `${Math.round(m.avgR * 100)}%`}</dd>
        </div>
        <div>
          <dt>가장 많이 빠진 매장</dt>
          <dd>{low ? <><span>{storeShort(low.s.name)}</span>{pctS(low.yoy)}</> : '—'}</dd>
        </div>
        <div>
          <dt>발주가 가장 오래 없는 매장</dt>
          <dd>{late ? <><span>{storeShort(late.s.name)}</span>{gapS(late.gap)}</> : '—'}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽: 매장 판 (매장마다 작은 칸) ---------- */
function Board({ m }: { m: M }) {
  const L = m.R.filter((r) => r.lv !== 'none');
  const avg = m.avgR;
  const off = (r: Row) => ({
    yoy: r.yoy != null && r.yoy <= -0.1,
    ratio: r.ratio != null && avg != null && Math.abs(r.ratio - avg) >= 0.06,
    gap: r.gap != null && r.gap >= 10,
    lastM: r.lastM != null && r.lastM < 1200,
  });
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장 판</h2>
        <p>점수 낮은 순 · 기준을 벗어난 값은 색으로</p>
      </header>
      <div className="tb-hboard">
        {L.map((r) => {
          const o = off(r);
          return (
            <div key={r.s.id} className={`tb-hboard-c is-${r.lv}`}>
              <p className="n">{storeShort(r.s.name)}<span className={`tb-lv is-${r.lv}`}>{LV[r.lv]}</span></p>
              <p className="s">
                <span className={o.yoy ? 'is-off' : ''}>매출 {pctS(r.yoy)}</span>
                <span className={o.ratio ? 'is-off' : ''}>발주 {r.ratio == null ? '—' : `${Math.round(r.ratio * 100)}%`}</span>
                <span className={o.gap ? 'is-off' : ''}>{gapS(r.gap)}</span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 매장별 진단 ---------- */
function Rows({ m }: { m: M }) {
  const need = m.cnt.risk + m.cnt.warn;
  const [f, setF] = useState<'all' | 'need' | 'ok'>(need ? 'need' : 'all');
  const L = m.R.filter((r) => (f === 'all' ? true : f === 'need' ? r.lv === 'risk' || r.lv === 'warn' : r.lv === 'ok' || r.lv === 'none'));
  const chips: [typeof f, string, number][] = [['all', '전체', m.R.length], ['need', '챙길 매장', need], ['ok', '양호', m.cnt.ok + m.cnt.none]];
  return (
    <TbPanel title="매장별 진단" note={`${m.range} · 같은 매장 기준 · 점수 낮은 순`}>
      <div className="tb-rk-ctl">
        <div className="tb-chips" role="group" aria-label="상태로 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>{l} {n}</button>
          ))}
        </div>
      </div>
      {L.length ? (
        <div className="tb-hl" role="table" aria-label="매장별 진단">
          <div className="tb-hl-h" role="row">
            <span role="columnheader">매장</span>
            <span role="columnheader">상태</span>
            <span role="columnheader" className="r">3개월 전년 대비</span>
            <span role="columnheader" className="r">발주/매출</span>
            <span role="columnheader" className="r">마지막 발주</span>
            <span role="columnheader" className="r">지난달 매출</span>
          </div>
          {L.map((r) => {
            const d = m.avgR != null && r.ratio != null ? r.ratio - m.avgR : null;
            return (
              <div key={r.s.id} className={`tb-hl-r is-${r.lv}`} role="row">
                <span className="n" role="cell">
                  {storeShort(r.s.name)}
                  {r.s.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                </span>
                <span role="cell"><span className={`tb-lv is-${r.lv}`}>{LV[r.lv]}{r.lv !== 'none' ? ` ${r.score}점` : ''}</span></span>
                <span className="v" role="cell"><TbDelta v={r.yoy == null ? null : r.yoy * 100} /></span>
                <span className="v" role="cell">
                  {r.ratio == null ? '—' : `${Math.round(r.ratio * 100)}%`}
                  {d != null ? <em>평균 {pctS(d)}p</em> : null}
                </span>
                <span className={`v ${r.gap != null && r.gap >= 10 ? 'is-off' : ''}`} role="cell">{gapS(r.gap)}</span>
                <span className="v" role="cell">{r.lastM == null ? '—' : man(Math.round(r.lastM))}</span>
                {r.why.length ? (
                  <div className="why" role="cell">
                    <ul>{r.why.map((w) => <li key={w}>{w}</li>)}</ul>
                    {r.todo.length ? <p>할 일 · {r.todo.join(' · ')}</p> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="tb-empty">{f === 'need' ? '지금 챙길 매장이 없어요. 모든 매장이 기준 안에 있어요.' : '해당하는 매장이 없어요'}</p>
      )}
      {m.prep.length ? (
        <p className="tb-hl-prep">
          <b>오픈 준비 {m.prep.length}곳</b>
          {m.prep.map((r) => storeShort(r.s.name)).join(' · ')} — 아직 매출 · 발주 기록이 없어 진단에서 뺐어요.
        </p>
      ) : null}
      <p className="tb-foot">
        점수는 100점에서 깎아요. 3개월 매출이 전년보다 20% 넘게 빠지면 -30점, 10% 넘게 빠지면 -15점 · 발주/매출이 브랜드 평균보다 6%p 넘게 높으면 -20점(로스 의심), 낮으면 -15점(외부 구입 의심) · 지난달 매출 1,200만 원 미만 -15점 · 발주가 10일 넘게 없으면 -15점. 85점 이상 양호, 65점 이상 주의, 그 아래 위험이에요.
      </p>
    </TbPanel>
  );
}

export function HealthN({ data }: { data: SalesData }) {
  const m = model(data);
  if (!m)
    return (
      <SkWrap label="매장 진단을 불러오는 중" className="sk-page">
        <SkKpis n={4} />
        <SkCards n={4} cols={1} lines={2} />
      </SkWrap>
    );
  if (!m.R.length) return <TbPanel title="매장 진단"><p className="tb-empty">진단할 매장이 없어요</p></TbPanel>;
  return (
    <div className="tb-stack tb-sales">
      <TbPanel className="tb-hero">
        <HealthK m={m} />
        <Board m={m} />
      </TbPanel>
      <Rows m={m} />
    </div>
  );
}
