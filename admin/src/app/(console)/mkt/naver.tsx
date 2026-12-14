'use client';

import { useEffect, useState } from 'react';
import { CountChart, KpiBox, Seg, Stacking, StoreSeg, SyncBar, addDays, dLab, openStores, placeIdOf, placeUrl, snsDates, soon, today, type Store } from './common';

/* 네이버 플레이스 리뷰 (기존 mktNaver2 + rvGrowth + mktAnalysis + rvSentView). 리뷰 수집 API 가 없어 숫자는 비어 있다. */

type Unit = 'week' | 'month' | 'year';
const rvPer = (d: string, unit: Unit) => {
  if (unit === 'month') return d.slice(0, 7);
  if (unit === 'year') return d.slice(0, 4);
  const wd = (new Date(`${d}T12:00:00+09:00`).getDay() + 6) % 7;
  return addDays(d, -wd);
};

/** 새 리뷰 증가 추이: 주 · 월 · 해마다 막대 (수집 전이라 0) */
function RvGrowth({ scope, sel, onPick }: { scope: Store[]; sel: string; onPick: (id: string) => void }) {
  const [unit, setUnit] = useState<Unit>('week');
  const td = today();
  const [mob, setMob] = useState(false);
  useEffect(() => setMob(window.innerWidth < 700), []);
  const N = unit === 'week' ? (mob ? 8 : 16) : unit === 'month' ? (mob ? 10 : 18) : 8;
  const keys: string[] = [];
  let k = rvPer(td, unit);
  for (let i = 0; i < N; i++) {
    keys.unshift(k);
    if (unit === 'week') k = addDays(k, -7);
    else if (unit === 'month') {
      const [y, m] = k.split('-').map(Number);
      k = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    } else k = String(Number(k) - 1);
  }
  const lbl = (x: string) =>
    unit === 'week' ? x.slice(5).replace('-', '/') : unit === 'month' ? (x.slice(5) === '01' || x === keys[0] ? `${x.slice(2, 4)}.` : '') + `${Number(x.slice(5))}월` : `${x}년`;
  const uName = unit === 'week' ? '주' : unit === 'month' ? '달' : '해';
  const u4 = unit === 'week' ? '주' : unit === 'month' ? '개월' : '년';
  const dash = <span className="mut">—</span>;
  const W = mob ? 360 : 680, H = mob ? 250 : 230, PL = 8, PB = 44, PT = 22;
  const n = keys.length;
  const bw = (W - PL * 2) / n;
  const C1 = '#e0603f', C2 = '#f4c3b1';
  const cols = keys.slice(-6);
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>
        {sel ? `${scope[0]?.name ?? ''} ` : ''}새 리뷰 증가 추이{' '}
        <span className="r">
          <Seg items={[['week', '주별'], ['month', '월별'], ['year', '연도별']]} cur={unit} onPick={setUnit} />
        </span>
      </h3>
      <div className="grid g4" style={{ margin: '4px 0 12px' }}>
        <KpiBox l={`이번 ${uName} 새 리뷰 (진행 중)`} v="0건" s={<>지난 {uName} 같은 기간 0건 대비 {dash}</>} />
        <KpiBox l={`지난 ${uName} 새 리뷰`} v="0건" s={<>그 전 {uName} 0건 대비 {dash}</>} />
        <KpiBox l={`최근 4${u4} 평균`} v="0건" s={<>그 전 4{u4} 평균 0건 대비 {dash}</>} />
        <KpiBox l="누적 방문자 리뷰" v="0건" s="네이버에 보이는 전체 리뷰 기준" />
      </div>
      <div className="legend" style={{ marginBottom: 4 }}>
        <span>
          <i style={{ background: C1 }} />글 리뷰
        </span>
        <span>
          <i style={{ background: C2 }} />키워드·별점 리뷰
        </span>
        <span className="xs mut">막대 아래 % = 직전 {uName} 대비</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: 'block', overflow: 'visible' }}>
        {[0.5, 1].map((f) => {
          const y = PT + (H - PT - PB) * (1 - f);
          return <line key={f} x1={PL} x2={W - PL} y1={y} y2={y} stroke="#eee" strokeDasharray="3 3" />;
        })}
        {keys.map((x, i) => {
          const cx = PL + bw * i + bw / 2;
          const y0 = H - PB;
          const isCur = i === n - 1;
          return (
            <g key={x}>
              <title>{`${lbl(x)}${isCur ? ' (진행 중)' : ''}: 글 리뷰 0 · 키워드·별점 0 = 0건`}</title>
              <text x={cx} y={y0 - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#333">
                0
              </text>
              <text x={cx} y={y0 + 15} textAnchor="middle" fontSize="10.5" fill="#666">
                {lbl(x)}
              </text>
              {isCur && (
                <text x={cx} y={y0 + 31} textAnchor="middle" fontSize="10" fill="#999">
                  진행 중
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {!sel && (
        <div className="tw" style={{ marginTop: 12 }}>
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                {cols.map((x, i) => (
                  <th key={x} className="n">
                    {lbl(x)}
                    {i === cols.length - 1 && <> <span className="xs mut">진행 중</span></>}
                  </th>
                ))}
                <th className="n">지난 {uName} 증감</th>
              </tr>
              {scope.map((s) => (
                <tr key={s.id}>
                  <td>
                    <a href="#" className="blu" onClick={(e) => (e.preventDefault(), onPick(s.id))}>
                      {s.name}
                    </a>
                  </td>
                  {cols.map((x, i) => (
                    <td key={x} className={`n${i === cols.length - 1 ? ' mut' : ''}`}>
                      <span className="mut">0</span>
                    </td>
                  ))}
                  <td className="n">{dash}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="xs mut" style={{ marginTop: 8 }}>
        네이버 방문자 리뷰를 작성일 기준으로 {unit === 'week' ? '월~일 한 주' : unit === 'month' ? '한 달' : '한 해'}씩 센 숫자예요. 흐린 막대는 아직 끝나지 않은 기간이라 &quot;같은 기간&quot; 비교를 따로
        보여드려요. 1시간마다 새로 반영돼요.
      </div>
    </div>
  );
}

/** 리뷰 분석 (기존 mktAnalysis + rvSentView) */
function Analysis({ stores, all, onTab }: { stores: Store[]; all: Store[]; onTab: (t: string) => void }) {
  const [mode, setMode] = useState<'day' | 'month' | 'year'>('month');
  const [sf, setSf] = useState('');
  const [sent, setSent] = useState<'pos' | 'neg' | 'neu'>('pos');
  const sfName = all.find((s) => s.id === sf)?.name;
  return (
    <>
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <Seg items={[['day', '일별'], ['month', '월별'], ['year', '년별']]} cur={mode} onPick={setMode} />
        <select style={{ width: 170 }} value={sf} onChange={(e) => setSf(e.target.value)}>
          <option value="">전체 매장</option>
          {all.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <span className="grow" />
        <button className="btn sm" onClick={soon}>
          AI 리뷰 분석 (Claude)
        </button>
      </div>
      <div className="grid g2" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <div className="card">
          <h3>
            리뷰 수 · 긍정/부정 <span className="r mut sm">수집된 리뷰 0건 기준</span>
          </h3>
          <div className="empty">아직 수집된 리뷰가 없습니다. &apos;리뷰 수집&apos; 탭에서 Aside에게 맡기거나 붙여넣으세요.</div>
        </div>
        <div className="card">
          <h3>자주 나온 표현</h3>
          <div className="empty">—</div>
        </div>
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>매장별 (수집 리뷰)</h3>
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th className="n">리뷰</th>
                <th className="n">부정</th>
                <th className="n">답글 미게시</th>
              </tr>
              {stores.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="n">0</td>
                  <td className="n">0</td>
                  <td className="n">0</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>
            네이버 리뷰 현황 <span className="r mut sm">시트 &apos;매장별 현황&apos;</span>
          </h3>
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th>최근 리뷰</th>
                <th className="n">평점</th>
                <th className="n">방문자</th>
                <th className="n">블로그</th>
                <th className="n">30일</th>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" id="rvSentCard" style={{ marginTop: 14 }}>
        <h3>
          긍정 · 부정 리뷰 보기{sfName ? ` · ${sfName}` : ''}{' '}
          <span className="r">
            <a href="#" className="sm blu" onClick={(e) => (e.preventDefault(), onTab('reply'))}>
              답글 관리로 →
            </a>
          </span>
        </h3>
        <div className="seg">
          {(
            [
              ['pos', '긍정 리뷰', 'grn'],
              ['neg', '부정 리뷰', ''],
              ['neu', '중립 · 기타', ''],
            ] as const
          ).map(([k, l, c]) => (
            <button key={k} className={sent === k ? 'on' : ''} onClick={() => setSent(k)}>
              {l} <b className={c}>0</b>
            </button>
          ))}
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          {sent === 'neg'
            ? '부정 표현이 들어 있거나 별점 3점 이하인 리뷰예요. 빨간 글자가 걸린 표현이에요.'
            : sent === 'pos'
              ? '긍정 표현(맛있 · 친절 · 깔끔 등)이 들어 있는 리뷰예요. 초록 글자가 걸린 표현이에요.'
              : '긍정 · 부정 표현이 없는 짧은 리뷰예요.'}
        </div>
        <div className="empty">{sent === 'neg' ? '부정 리뷰가 없어요' : '해당 리뷰가 없어요'}</div>
      </div>
    </>
  );
}

export function NaverTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<'table' | 'day' | 'week' | 'year'>('table');
  const open = openStores(rows);
  const S = open.filter((s) => placeIdOf(s));
  const scope = sel ? S.filter((s) => s.id === sel) : S;
  const td = today();
  const dates = snsDates(mode === 'table' ? 'day' : mode);
  const selName = sel ? S.find((s) => s.id === sel)?.name : '전체';

  return (
    <>
      <SyncBar />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <StoreSeg list={S.map((s) => [s.id, s.name])} cur={sel} onPick={setSel} />
      </div>
      <div className="grid g4">
        <KpiBox l="방문자 리뷰 (네이버 실시간)" v="—" s={<>오늘 <Stacking /> · 7일 <Stacking /></>} />
        <KpiBox l="블로그 리뷰" v="—" s={<>7일 <Stacking /></>} />
        <KpiBox l="평균 별점" v="—" s="별점 비공개" />
        <KpiBox
          l="최근 30일 새 리뷰"
          v="0건"
          s={
            <>
              <span className="grn">긍정 0%</span> · <span className="mut">부정 0건</span> · 답글 필요 0건
            </>
          }
        />
      </div>
      <RvGrowth scope={scope} sel={sel} onPick={setSel} />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          매장별 네이버 리뷰 <span className="r mut sm">방문자 · 블로그 리뷰 수와 별점은 네이버 실시간, 새 리뷰는 Aside가 읽은 최근 리뷰 기준</span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th className="n">방문자 리뷰</th>
                <th className="n">오늘</th>
                <th className="n">7일</th>
                <th className="n">블로그</th>
                <th className="n">별점</th>
                <th className="n">새 리뷰 7일</th>
                <th className="n">30일</th>
                <th className="n">긍정</th>
                <th className="n">부정</th>
                <th className="n">답글률</th>
                <th>최근 리뷰</th>
                <th>14일</th>
                <th></th>
              </tr>
              {S.map((s) => (
                <tr key={s.id} style={sel === s.id ? { background: 'var(--bg3)' } : undefined}>
                  <td>
                    <a href="#" className="blu" onClick={(e) => (e.preventDefault(), setSel(s.id))}>
                      {s.name}
                    </a>
                  </td>
                  <td className="n b">—</td>
                  <td className="n">
                    <span className="mut">—</span>
                  </td>
                  <td className="n">
                    <span className="mut">—</span>
                  </td>
                  <td className="n">—</td>
                  <td className="n">
                    <span className="mut">비공개</span>
                  </td>
                  <td className="n">0</td>
                  <td className="n">0</td>
                  <td className="n grn">0</td>
                  <td className="n ">0</td>
                  <td className="n">—</td>
                  <td className="sm">—</td>
                  <td></td>
                  <td>
                    <a className="xs blu" href={placeUrl(s)} target="_blank" rel="noreferrer">
                      열기 ↗
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          {mode === 'table' ? '날짜별 리뷰 현황' : '방문자 리뷰 누적 추이'}{' '}
          <span className="r">
            <Seg
              items={[
                ['table', '날짜별 표'],
                ['day', '일간'],
                ['week', '주간'],
                ['year', '년간'],
              ]}
              cur={mode}
              onPick={setMode}
            />
          </span>
        </h3>
        {mode === 'table' ? (
          <div className="empty">아직 쌓인 날짜가 없어요</div>
        ) : (
          <CountChart
            labels={dates.map((d) => dLab(d, mode))}
            series={[
              { name: `${selName} 방문자 리뷰`, color: '#e5432f', data: dates.map(() => null) },
              { name: '블로그 리뷰', color: '#5aa9ff', data: dates.map(() => null) },
            ]}
            hgt={190}
            unit="건"
          />
        )}
        <div className="xs mut" style={{ marginTop: 6 }}>
          {td.slice(5).replace('-', '/')}부터 매일 쌓여요. 오늘 증가 = 어제 마지막 숫자와 비교.
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          최근 리뷰{' '}
          <span className="r">
            <a href="#" className="sm blu" onClick={(e) => (e.preventDefault(), onTab('reply'))}>
              AI 댓글 관리로 →
            </a>
          </span>
        </h3>
        <div className="empty">리뷰 없음</div>
      </div>
      <div style={{ marginTop: 14 }}>
        <Analysis stores={open} all={(rows ?? []).filter((s) => s.type !== 'PARTNER')} onTab={onTab} />
      </div>
    </>
  );
}
