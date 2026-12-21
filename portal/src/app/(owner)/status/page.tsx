'use client';

import { useEffect, useRef, useState } from 'react';
import { SkChart, SkChips, SkKpis, SkList, SkWrap } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { Icon } from '@the-besir/ui';
import { LoadFail, PageH, Sec, St } from '@/components/on';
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
    <div className="on-bars" ref={box} role="img" aria-label="발주 금액 막대">
      {rows.map(([l, v, sub]) => (
        <div key={l} className={`on-b${hi === l ? ' is-on' : ''}`} title={`${l} ${won(v)}`}>
          <span className="on-b-v">{v ? manK(v) : ''}</span>
          <i style={{ height: Math.max(v ? 4 : 0, Math.round((v / mx) * 120)) }} />
          <span className="on-b-l">{sub}</span>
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

  if (err) return <LoadFail msg={err} />;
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

  const MODES = [
    ['d', '일'],
    ['m', '월'],
    ['y', '년'],
  ] as const;

  return (
    <div className="on-pg">
      <PageH title="현황" sub="제때 · 앱 발주를 합친 금액이에요 (부가세 포함)" />
      <div className="on-seg" role="group" aria-label="기간 단위">
        {MODES.map(([k, l]) => (
          <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>
            {l}
          </button>
        ))}
      </div>

      <div className="on-hero">
        <div className="on-hero-l">{lab} 발주</div>
        <div className="on-hero-v">
          {manK(tot)}
          <small>원</small>
        </div>
        <p className="on-hero-s">
          {P.length}건
          {pct != null && (
            <>
              {' · 이전 대비 '}
              <span className={pct >= 0 ? 'on-up' : 'on-down'}>
                {pct >= 0 ? '▲' : '▼'} {Math.abs(pct)}%
              </span>
            </>
          )}
        </p>
        <dl className="on-hero-2">
          <div>
            <dt>1회 평균</dt>
            <dd>{P.length ? `${manK(tot / P.length)}원` : '없음'}</dd>
          </div>
          <div>
            <dt>최근 발주</dt>
            <dd>{O[0] ? O[0].d.slice(5).replace('-', '/') : '없음'}</dd>
          </div>
        </dl>
      </div>

      <Sec title={`${mode === 'd' ? '일별' : mode === 'm' ? '월별' : '연도별'} 발주 금액`}>
        <Bars rows={rows} hi={hi} />
        <div className="on-bars-base" />
      </Sec>

      {top.length > 0 && (
        <Sec title={`${lab} 많이 시킨 품목`}>
          <div className="on-list">
            {top.map(([n, [q, a]], i) => (
              <div key={n} className="on-li">
                <span className="on-rank">{i + 1}</span>
                <div className="on-li-x">
                  <div className="on-li-n">{n}</div>
                  <div className="on-li-s">{q}개</div>
                </div>
                <div className="on-li-v">{manK(a)}</div>
              </div>
            ))}
          </div>
        </Sec>
      )}

      <Sec
        title="최근 발주"
        actions={
          <button type="button" className="tb-btn is-s" onClick={() => download(O)} disabled={!O.length}>
            <Icon name="download" size={16} />
            엑셀로 받기
          </button>
        }
        note="제때 발주는 본사가 제때 기록을 가져와 보여 줘요"
      >
        <div className="on-list">
          {O.slice(0, 15).map((o) => (
            <details key={o.id} className="on-det">
              <summary>
                <span className="on-src">
                  <St tone={o.src === 'jette' ? 'neutral' : 'info'} dot={false}>
                    {o.src === 'jette' ? '제때' : '앱'}
                  </St>
                </span>
                <div className="on-li-x">
                  <div className="on-li-n">
                    {o.d.slice(5).replace('-', '/')} · {o.it.length}품목
                  </div>
                  <div className="on-li-s">{o.ret ? '반품' : o.st}</div>
                </div>
                <div className="on-li-v">{won(o.tot)}</div>
                <span className="on-chev"><Icon name="chevD" size={16} /></span>
              </summary>
              <div className="on-det-b">
                {o.it.map(([n, q, a], i) => (
                  <div key={i} className="on-it">
                    <span>
                      {n} × {q}
                    </span>
                    <span>{won(a)}</span>
                  </div>
                ))}
                {o.ship && (
                  <div className="on-cap">
                    배송 {o.ship}
                    {o.no ? ` · ${o.no}` : ''}
                  </div>
                )}
              </div>
            </details>
          ))}
        </div>
      </Sec>
    </div>
  );
}
