'use client';

import { toast } from '@the-besir/ui';
import {
  DOW, addDays, addYm, dLabel, dayRows, dow, fmt, kstHour, man, sum, today, ymNow,
  type SalesData, type SetSub, type Sub,
} from './sales-data';
import { K, storeNames } from './ui';

const soon = () => toast('준비 중이에요');

/* ===== 오늘 실시간 매출 (기존 liveCard). 실시간 API 가 아직 없어 '기다리는 중' 카드 + 어제 최종만 ===== */
export function LiveCard({ data }: { data: SalesData }) {
  const yd0 = addDays(today(), -1);
  const yb: Record<string, number> = {};
  dayRows(data.daily(yd0.slice(0, 7))).filter((r) => r.date === yd0).forEach((r) => { yb[r.store] = (yb[r.store] || 0) + r.amount; });
  const ye = Object.entries(yb).sort((a, b) => b[1] - a[1]);
  const yt = ye.reduce((a, b) => a + b[1], 0);
  return (
    <div className="card live-c" style={{ marginBottom: 16 }}>
      <div className="row wrap" style={{ gap: 6 }}>
        <span className="live-dot"></span>
        <b>오늘 실시간 매출</b>
        <span className="xs mut">{kstHour() < 10 ? '10시부터 10분마다 POS에서 가져와요' : '데이터를 기다리는 중이에요'}</span>
        <span className="grow"></span>
        <button className="btn sm ghost" onClick={soon}>새로고침</button>
      </div>
      {yt ? (
        <div className="sm" style={{ marginTop: 8 }}>
          어제 최종 <b>{fmt(Math.round(yt * 10) / 10, 1)}만</b>{' '}
          <span className="xs mut">
            · {ye.slice(0, 3).map(([n, v]) => n.replace(/점$/, '') + ' ' + fmt(Math.round(v * 10) / 10, 1) + '만').join(' · ')}
            {ye.length > 3 ? ' 외 ' + (ye.length - 3) + '곳' : ''}
          </span>
        </div>
      ) : null}
    </div>
  );
}

/* ===== 일매출 달력 (기존 salesDayView) ===== */
export function SalesDayView({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const cur = (sub.dsYm as string) || ymNow();
  const [cy, cm] = cur.split('-').map(Number);
  const stf = (sub.dsSt as string) || '';
  const pym = addYm(cur, -1);
  const D0 = [...dayRows(data.daily(pym), stf), ...dayRows(data.daily(cur), stf)];
  const dayTot: Record<string, number> = {};
  const dayBy: Record<string, Record<string, number>> = {};
  D0.forEach((r) => {
    dayTot[r.date] = (dayTot[r.date] || 0) + r.amount;
    (dayBy[r.date] = dayBy[r.date] || {})[r.store] = (dayBy[r.date][r.store] || 0) + r.amount;
  });
  const lead = new Date(cy, cm - 1, 1).getDay();
  const last = new Date(cy, cm, 0).getDate();
  const mdays = Array.from({ length: last }, (_, i) => cur + '-' + String(i + 1).padStart(2, '0'));
  const vals = mdays.map((d) => dayTot[d] || 0).filter((v) => v > 0);
  const mx = Math.max(1, ...vals);
  const mtot = sum(vals);
  const ptot = sum(Object.entries(dayTot).filter(([d]) => d.slice(0, 7) === pym).map(([, v]) => v));
  const best = mdays.filter((d) => dayTot[d]).sort((a, b) => dayTot[b] - dayTot[a])[0];
  const td = today();
  const dsDay = (sub.dsDay as string) || '';
  const sel = dsDay && dsDay.slice(0, 7) === cur ? dsDay : mdays.filter((d) => dayTot[d]).pop() || (td.slice(0, 7) === cur ? td : mdays[0]);
  const stores = storeNames(data.stores);
  const openStores = (data.stores || []).filter((s) => s.status !== 'CLOSED');

  const wPattern = (() => {
    const w = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0];
    mdays.forEach((d) => { if (dayTot[d]) { w[dow(d)] += dayTot[d]; n[dow(d)]++; } });
    const avg = w.map((v, i) => (n[i] ? v / n[i] : 0));
    const bi = avg.indexOf(Math.max(...avg));
    return Math.max(...avg) ? DOW[bi] + '요일' : '—';
  })();

  const dv = dayTot[sel] || 0;
  const by = dayBy[sel] || {};
  const bm = Math.max(1, ...Object.values(by));
  const wv = dayTot[addDays(sel, -7)];
  const rows = D0.filter((r) => r.date.slice(0, 7) === cur).reverse();

  return (
    <>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <div className="seg">
          <button onClick={() => set({ dsYm: addYm(cur, -1), dsDay: '' })}>‹</button>
          <button className="on" style={{ minWidth: 110 }}>{cy}년 {cm}월</button>
          <button onClick={() => set({ dsYm: addYm(cur, 1), dsDay: '' })}>›</button>
        </div>
        {cur !== ymNow() && <button className="btn sm ghost" onClick={() => set({ dsYm: '', dsDay: '' })}>이번 달</button>}
        <div className="seg" style={{ flexWrap: 'wrap' }}>
          {[['', '전체'], ...stores.map((s) => [s, s])].map(([v, n]) => (
            <button key={v || '__'} className={stf === v ? 'on' : ''} onClick={() => set({ dsSt: v })}>{n}</button>
          ))}
        </div>
      </div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <K l={cm + '월 누적'} v={man(Math.round(mtot))} s={vals.length + '일 기록 · ' + (ptot ? '전월 ' + man(Math.round(ptot)) : '전월 기록 없음')} />
        <K l="일 평균" v={vals.length ? man(Math.round(mtot / vals.length)) : '—'} s={stf || '전체 매장'} />
        <K l="최고일" v={best ? Number(best.slice(8)) + '일 (' + DOW[dow(best)] + ')' : '—'} s={best ? man(Math.round(dayTot[best])) : ''} />
        <K l="요일 패턴" v={wPattern} s="평균 매출이 가장 높은 요일" />
      </div>
      <div className="grid g2" style={{ gridTemplateColumns: '1.55fr 1fr', alignItems: 'start' }}>
        <div className="card">
          <div className="cal-w">
            {DOW.map((x, i) => (
              <div key={x} className={`cal-h ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}`}>{x}</div>
            ))}
            {Array.from({ length: lead }, (_, i) => <div key={'e' + i} className="cal-c emp"></div>)}
            {mdays.map((d) => {
              const v = dayTot[d];
              const k = v ? Math.max(0.12, v / mx) : 0;
              const w = dow(d);
              const n = dayBy[d] ? Object.keys(dayBy[d]).length : 0;
              return (
                <button
                  key={d}
                  className={'cal-c' + (d === sel ? ' on' : '') + (d === td ? ' td' : '') + (v ? '' : ' none')}
                  onClick={() => set({ dsYm: cur, dsDay: d })}
                  style={{ ['--k' as string]: k.toFixed(2) }}
                >
                  <span className={'cd ' + (w === 0 ? 'sun' : w === 6 ? 'sat' : '')}>{Number(d.slice(8))}</span>
                  {v ? (
                    <>
                      <b>{v >= 100 ? fmt(Math.round(v)) : fmt(v, 1)}<small>만</small></b>
                      <span className="cn">{n}곳</span>
                    </>
                  ) : d < td ? (
                    <span className="cn mut">기록 없음</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="row xs mut" style={{ marginTop: 10, gap: 8 }}>
            <span>적음</span><span className="cal-leg"></span><span>많음</span><span className="grow"></span>
            <span>날짜를 누르면 매장별 매출이 보여요 · POS 연동 7곳은 매일 아침 자동 기록</span>
          </div>
        </div>
        <div className="card">
          <h3>
            {dLabel(sel)} 매출{' '}
            <span className="r">
              {wv ? (
                <>
                  <span className={'delta ' + (dv >= wv ? 'up' : 'dn')}>{dv >= wv ? '▲' : '▼'} {Math.abs(Math.round((dv / wv - 1) * 100))}%</span>{' '}
                  <span className="xs mut">지난주 같은 요일</span>
                </>
              ) : null}
            </span>
          </h3>
          <div className="cal-big">{dv ? man(Math.round(dv * 10) / 10) : '기록 없음'}</div>
          {Object.keys(by).length ? (
            Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, v]) => (
              <div key={n} className="row" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ width: 96 }} className="sm">{n}</span>
                <div className="hbar grow"><i style={{ width: ((v / bm) * 100).toFixed(1) + '%' }}></i></div>
                <b className="sm" style={{ width: 64, textAlign: 'right' }}>{man(Math.round(v * 10) / 10)}</b>
                <span className="xs mut" style={{ width: 38, textAlign: 'right' }}>{dv ? Math.round((v / dv) * 100) : 0}%</span>
              </div>
            ))
          ) : (
            <div className="empty">이 날은 기록된 매출이 없어요</div>
          )}
          <details style={{ marginTop: 14 }}>
            <summary className="sm b" style={{ cursor: 'pointer' }}>이 날 매출 직접 입력</summary>
            <div className="fg" id="dsf" style={{ marginTop: 10 }}>
              <div className="fg fg2">
                <div><label>날짜</label><input type="date" name="date" key={sel} defaultValue={sel} /></div>
                <div>
                  <label>매장</label>
                  <select name="store">{openStores.map((s) => <option key={s.id}>{s.name}</option>)}</select>
                </div>
              </div>
              <div className="fg fg2">
                <div><label>매출 (만원)</label><input name="amount" inputMode="decimal" placeholder="예: 185" /></div>
                <div><label>비고</label><input name="note" placeholder="선택" /></div>
              </div>
              <button className="btn pri" onClick={soon}>구글 시트에 기록</button>
              <div className="xs mut">POS 연동 매장(본점 · 경기광주 · 오창 · 구리갈매 · 박달 · 동탄 · 진사리)은 자동으로 들어와요. 청주지웰시티점만 입력하세요.</div>
            </div>
          </details>
        </div>
      </div>
      <HourCard sel={sel} stf={stf} cur={cur} sub={sub} set={set} />
      <details className="card" style={{ marginTop: 16 }}>
        <summary className="b" style={{ cursor: 'pointer' }}>
          {cm}월 입력 내역 {rows.length}건 <span className="xs mut">(눌러서 펼치기)</span>
        </summary>
        <div className="tw" style={{ marginTop: 10 }}>
          <table>
            <tbody>
              <tr><th>날짜</th><th>매장</th><th className="n">매출(만원)</th><th>비고</th><th>입력</th></tr>
              {rows.map((r) => (
                <tr key={r.date + r.store}>
                  <td>{r.date}</td><td>{r.store}</td><td className="n">{fmt(r.amount, 1)}</td><td></td><td className="mut xs"></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/* ===== 시간대별 매출 (기존 hourCard). 시간대 API 가 아직 없어 빈 상태 ===== */
function HourCard({ sel, stf, cur, sub, set }: { sel: string; stf: string; cur: string; sub: Sub; set: SetSub }) {
  const mode = (sub.hrMode as string) || 'd';
  const wd = DOW[dow(sel)];
  const cm = Number(cur.slice(5, 7));
  const ttl = mode === 'w' ? '최근 4주 ' + wd + '요일 평균' : mode === 'm' ? cm + '월 하루 평균' : dLabel(sel);
  return (
    <div className="card hcard" style={{ marginTop: 16 }}>
      <h3>
        시간대별 매출{' '}
        <span className="xs mut" style={{ fontWeight: 500 }}>{ttl}{stf ? ' · ' + stf : ' · POS 7곳'}</span>
        <span className="r">
          <div className="seg">
            {([['d', '이 날'], ['w', '요일 평균'], ['m', '월 평균']] as const).map(([k, n]) => (
              <button key={k} className={mode === k ? 'on' : ''} onClick={() => set({ hrMode: k })}>{n}</button>
            ))}
          </div>
        </span>
      </h3>
      <div className="empty">
        {stf === '청주지웰시티점' ? '청주지웰시티점은 POS 연동 전이라 시간대 매출이 없어요' : '이 날은 시간대 매출 기록이 없어요 (2026년 9월 1일부터 있어요)'}
      </div>
    </div>
  );
}

/* ===== 점심 · 저녁 매출 (기존 ldCard). 시간대 API 가 아직 없어 빈 상태 ===== */
export function LdCard({ kind, sub }: { kind: 'd' | 'm' | 'y'; sub: Sub }) {
  const stf = (sub.dsSt as string) || '';
  let title: string;
  if (kind === 'd') {
    const [cy, cm] = ((sub.dsYm as string) || ymNow()).split('-').map(Number);
    title = cy + '년 ' + cm + '월 일별 점심 · 저녁';
  } else if (kind === 'm') {
    title = Number(sub.dsY || ymNow().slice(0, 4)) + '년 월별 점심 · 저녁';
  } else title = '연도별 점심 · 저녁';
  return (
    <div className="card hcard" style={{ marginTop: 16 }}>
      <h3>
        {title} <span className="xs mut" style={{ fontWeight: 500 }}>{stf || 'POS 7곳'} · 단위 만원</span>
      </h3>
      <div className="empty">
        {stf === '청주지웰시티점' ? '청주지웰시티점은 POS 연동 전이라 시간대 매출이 없어요' : '이 기간은 시간대 매출 기록이 없어요 (2026년 9월 1일부터 있어요)'}
      </div>
      <div className="xs mut" style={{ marginTop: 10 }}>
        점심 = 16시 전 결제 · 저녁 = 16시부터 마감까지 결제. POS 시간대 리포트(2026년 9월 1일부터) 기준이라 위 일매출 · 월매출 합계와 조금 다를 수 있어요. 청주지웰시티점은 빠져요. 줄을 누르면 위 달력도 그 날짜(달)로 바뀌어요.
      </div>
    </div>
  );
}
