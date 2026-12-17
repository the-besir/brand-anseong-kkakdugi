'use client';

import { useEffect, useRef, useState } from 'react';
import { SkChart, SkChips, SkKpis, SkList, SkWrap } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { addDays, addMonths, manK, won } from '@/lib/format';

interface Row {
  id: string;
  no: string | null;
  d: string;
  ship: string | null;
  src: 'jette' | 'app';
  st: string;
  ret: boolean;
  tot: number;
  it: [string, number, number][];
}
interface History {
  today: string;
  orders: Row[];
}
type Mode = 'd' | 'm' | 'y';

const sumTot = (xs: Row[]) => xs.reduce((a, o) => a + o.tot, 0);

function Bars({ rows, hi }: { rows: [string, number, string][]; hi: string }) {
  const mx = Math.max(1, ...rows.map((r) => r[1]));
  // 좁은 화면에서는 막대가 가로로 스크롤된다. 최근(오른쪽 끝)이 먼저 보이게 끝으로 민다
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [rows.length, hi]);
  return (
    <div className="kbars" ref={box}>
      {rows.map(([l, v, sub]) => (
        <div key={l} className={`kb${hi === l ? ' on' : ''}`} title={`${l} ${won(v)}`}>
          <span className="kv">{v ? manK(v) : ''}</span>
          <i style={{ height: Math.max(v ? 4 : 0, Math.round((v / mx) * 120)) }} />
          <span className="kl">{sub}</span>
        </div>
      ))}
    </div>
  );
}

/** CSV(엑셀에서 열림)로 발주 기록 받기 */
function download(rows: Row[]) {
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const lines = [['주문일', '배송일', '번호', '출처', '상태', '품목', '수량', '금액(부가세 포함)']];
  rows.forEach((o) => {
    if (!o.it.length) lines.push([o.d, o.ship ?? '', o.no ?? '', o.src === 'jette' ? '제때' : '앱', o.st, '', '', String(o.tot)]);
    o.it.forEach(([n, q, a]) => lines.push([o.d, o.ship ?? '', o.no ?? '', o.src === 'jette' ? '제때' : '앱', o.st, n, String(q), String(a)]));
  });
  const blob = new Blob([`﻿${lines.map((l) => l.map(esc).join(',')).join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `발주기록_${rows[rows.length - 1]?.d ?? ''}_${rows[0]?.d ?? ''}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** 현황 탭: 기존 점주앱 renderDash (일 · 월 · 년 발주 금액, 많이 시킨 품목, 최근 발주) */
export default function StatusTab() {
  const [D, setD] = useState<History | null>(null);
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<Mode>('d');

  useEffect(() => {
    api<History>('owner/orders/history')
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, []);

  if (err) return <div className="card red">불러오지 못했어요: {err}</div>;
  // 받기 전: 일 · 월 · 년 칸 → 발주 · 평균 칸 → 그래프 → 품목 목록 모양
  if (!D)
    return (
      <SkWrap className="sk-page">
        <SkChips n={3} />
        <SkKpis n={2} />
        <SkChart h={160} title={false} />
        <SkList rows={5} avatar={false} />
      </SkWrap>
    );

  const O = D.orders;
  const td = D.today;
  const ym = td.slice(0, 7);
  const byKey = (f: (o: Row) => string) => {
    const r: Record<string, number> = {};
    O.forEach((o) => (r[f(o)] = (r[f(o)] ?? 0) + o.tot));
    return r;
  };

  let rows: [string, number, string][] = [];
  let inP: (o: Row) => boolean;
  let prevP: (o: Row) => boolean;
  let lab: string;
  let hi: string;
  if (mode === 'd') {
    const s = byKey((o) => o.d);
    for (let i = 29; i >= 0; i--) {
      const d = addDays(td, -i);
      rows.push([d, s[d] ?? 0, String(Number(d.slice(8)))]);
    }
    inP = (o) => o.d >= addDays(td, -29);
    prevP = (o) => o.d < addDays(td, -29) && o.d >= addDays(td, -59);
    lab = '최근 30일';
    hi = td;
  } else if (mode === 'm') {
    const s = byKey((o) => o.d.slice(0, 7));
    for (let i = 11; i >= 0; i--) {
      const m = addMonths(ym, -i);
      rows.push([m, s[m] ?? 0, `${Number(m.slice(5))}월`]);
    }
    inP = (o) => o.d.slice(0, 7) === ym;
    prevP = (o) => o.d.slice(0, 7) === addMonths(ym, -1);
    lab = `${Number(ym.slice(5))}월`;
    hi = ym;
  } else {
    const s = byKey((o) => o.d.slice(0, 4));
    rows = [...new Set(O.map((o) => o.d.slice(0, 4)))].sort().map((y) => [y, s[y] ?? 0, `${y}년`]);
    inP = (o) => o.d.slice(0, 4) === td.slice(0, 4);
    prevP = (o) => o.d.slice(0, 4) === String(Number(td.slice(0, 4)) - 1);
    lab = `${td.slice(0, 4)}년`;
    hi = td.slice(0, 4);
  }

  const P = O.filter(inP);
  const tot = sumTot(P);
  const ptot = sumTot(O.filter(prevP));
  const pct = ptot ? Math.round((tot / ptot - 1) * 100) : null;
  const it: Record<string, [number, number]> = {};
  P.forEach((o) =>
    o.it.forEach(([n, q, a]) => {
      const x = (it[n] ??= [0, 0]);
      x[0] += q;
      x[1] += a;
    }),
  );
  const top = Object.entries(it)
    .sort((a, b) => b[1][1] - a[1][1])
    .slice(0, 8);

  return (
    <div className="owner-pg">
      <div className="kseg">
        {(
          [
            ['d', '일'],
            ['m', '월'],
            ['y', '년'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="kgrid">
        <div className="card kk">
          <div className="l">{lab} 발주</div>
          <div className="v">{manK(tot)}원</div>
          <div className="s">
            {P.length}건
            {pct != null && (
              <>
                {' '}
                · 이전 대비{' '}
                <b className={pct >= 0 ? 'red' : 'grn'}>
                  {pct >= 0 ? '▲' : '▼'}
                  {Math.abs(pct)}%
                </b>
              </>
            )}
          </div>
        </div>
        <div className="card kk">
          <div className="l">1회 평균</div>
          <div className="v">{P.length ? `${manK(tot / P.length)}원` : '—'}</div>
          <div className="s">최근 발주 {O[0] ? O[0].d.slice(5).replace('-', '/') : '—'}</div>
        </div>
      </div>
      <div className="card" style={{ marginTop: 12 }}>
        <b>{mode === 'd' ? '일별' : mode === 'm' ? '월별' : '연도별'} 발주 금액</b>
        <Bars rows={rows} hi={hi} />
      </div>
      {top.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <b>{lab} 많이 시킨 품목</b>
          {top.map(([n, [q, a]], i) => (
            <div key={n} className="row" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
              <span className="xs mut" style={{ width: 18 }}>
                {i + 1}
              </span>
              <span className="sm grow brk">{n}</span>
              <span className="xs mut">{q}개</span>
              <b className="sm" style={{ width: 72, textAlign: 'right' }}>
                {manK(a)}
              </b>
            </div>
          ))}
        </div>
      )}
      <div className="card" style={{ marginTop: 12 }}>
        <b>최근 발주</b>
        {O.slice(0, 15).map((o) => (
          <details key={o.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <summary className="row" style={{ listStyle: 'none', cursor: 'pointer' }}>
              <span className={`ot-tag ${o.src === 'jette' ? 'b' : 'y'}`}>{o.src === 'jette' ? '제때' : '앱'}</span>
              <span className="sm grow">
                {o.d.slice(5).replace('-', '/')} · {o.it.length}품목 <span className="xs mut">{o.ret ? '반품' : o.st}</span>
              </span>
              <b className="sm">{won(o.tot)}</b>
            </summary>
            <div className="xs brk" style={{ margin: '6px 0 0 4px', lineHeight: 1.8 }}>
              {o.it.map(([n, q, a], i) => (
                <div key={i}>
                  {n} × {q} <span className="mut">{won(a)}</span>
                </div>
              ))}
              {o.ship && (
                <div className="mut">
                  배송 {o.ship} · {o.no}
                </div>
              )}
            </div>
          </details>
        ))}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn sm op-wide" onClick={() => download(O)} disabled={!O.length}>
          발주 기록 받기 (엑셀)
        </button>
        <span className="grow" />
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        제때 발주는 본사가 제때 기록을 가져와 보여 줘요. 금액은 부가세 포함이에요.
      </div>
    </div>
  );
}
