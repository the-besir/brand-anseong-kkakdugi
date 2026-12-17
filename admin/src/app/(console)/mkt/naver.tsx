'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Modal, SkChart, SkList, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import {
  CountChart,
  KpiBox,
  Seg,
  Stacking,
  StoreSeg,
  SyncBar,
  addDays,
  dLab,
  openStores,
  placeIdOf,
  placeUrl,
  snsDates,
  today,
  MktSkel,
  useMktSummary,
  type InboxItem,
  type MktStoreRow,
  type Store,
} from './common';

/* 네이버 플레이스 리뷰 (기존 mktNaver2 + rvGrowth + mktAnalysis + rvSentView). 숫자는 server mkt API */

type Growth = Record<string, Record<string, { text: number; short: number }>>;
const n0 = (v: number | null | undefined) => (v == null ? '—' : v.toLocaleString('ko-KR'));
const pctD = (a: number, b: number) => (b ? `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round(((a - b) / b) * 100))}%` : '—');
/** 리뷰 본문에서 걸린 표현을 색으로 */
function Hi({ t, pos, neg }: { t: string; pos: string[]; neg: string[] }) {
  const words = [...pos.map((w) => [w, 'grn'] as const), ...neg.map((w) => [w, 'red'] as const)];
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
  const [g, setG] = useState<Growth>({});
  useEffect(() => {
    api<{ byStore: Growth }>(`mkt/growth?unit=${unit}`)
      .then((r) => setG(r.byStore))
      .catch(() => setG({}));
  }, [unit]);
  const cnt = (ids: string[], k: string) =>
    ids.reduce(
      (a, id) => {
        const v = g[id]?.[k];
        return v ? { text: a.text + v.text, short: a.short + v.short } : a;
      },
      { text: 0, short: 0 },
    );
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
  const ids = scope.map((s) => s.id);
  const V = keys.map((k) => cnt(ids, k));
  const tot = V.map((v) => v.text + v.short);
  const mx = Math.max(1, ...tot);
  const cur = tot[n - 1] ?? 0,
    prev = tot[n - 2] ?? 0,
    prev2 = tot[n - 3] ?? 0;
  const avg = (a: number[]) => (a.length ? Math.round((a.reduce((x, y) => x + y, 0) / a.length) * 10) / 10 : 0);
  const last4 = avg(tot.slice(-5, -1)),
    prior4 = avg(tot.slice(-9, -5));
  // 진행 중인 기간: 지난 기간의 같은 날짜까지와 비교 (주 단위만 정확, 나머지는 지난 기간 전체)
  const allTime = Object.values(g).reduce((a, m) => a + Object.values(m).reduce((x, v) => x + v.text + v.short, 0), 0);
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>
        {sel ? `${scope[0]?.name ?? ''} ` : ''}새 리뷰 증가 추이{' '}
        <span className="r">
          <Seg items={[['week', '주별'], ['month', '월별'], ['year', '연도별']]} cur={unit} onPick={setUnit} />
        </span>
      </h3>
      <div className="grid g4" style={{ margin: '4px 0 12px' }}>
        <KpiBox l={`이번 ${uName} 새 리뷰 (진행 중)`} v={`${cur}건`} s={<>지난 {uName} {prev}건 대비 {prev ? pctD(cur, prev) : dash}</>} />
        <KpiBox l={`지난 ${uName} 새 리뷰`} v={`${prev}건`} s={<>그 전 {uName} {prev2}건 대비 {prev2 ? pctD(prev, prev2) : dash}</>} />
        <KpiBox l={`최근 4${u4} 평균`} v={`${last4}건`} s={<>그 전 4{u4} 평균 {prior4}건 대비 {prior4 ? pctD(last4, prior4) : dash}</>} />
        <KpiBox l="수집한 방문자 리뷰" v={`${allTime}건`} s="수집 · 붙여넣기로 들어온 전체 리뷰" />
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
          const v = V[i];
          const hT = ((H - PT - PB) * v.text) / mx,
            hS = ((H - PT - PB) * v.short) / mx;
          const bwi = Math.max(6, bw * 0.6);
          const d = i > 0 && tot[i - 1] ? Math.round(((tot[i] - tot[i - 1]) / tot[i - 1]) * 100) : null;
          return (
            <g key={x} opacity={isCur ? 0.55 : 1}>
              <title>{`${lbl(x)}${isCur ? ' (진행 중)' : ''}: 글 리뷰 ${v.text} · 키워드·별점 ${v.short} = ${tot[i]}건`}</title>
              <rect x={cx - bwi / 2} y={y0 - hT - hS} width={bwi} height={hS} fill={C2} rx={2} />
              <rect x={cx - bwi / 2} y={y0 - hT} width={bwi} height={hT} fill={C1} rx={2} />
              <text x={cx} y={y0 - hT - hS - 5} textAnchor="middle" fontSize="11" fontWeight="700" fill="#333">
                {tot[i]}
              </text>
              {!isCur && d != null && (
                <text x={cx} y={y0 + 29} textAnchor="middle" fontSize="9.5" fill={d >= 0 ? '#1a9b5b' : '#d93025'}>
                  {d >= 0 ? '+' : ''}
                  {d}%
                </text>
              )}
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
                  {cols.map((x, i) => {
                    const v = cnt([s.id], x);
                    return (
                      <td key={x} className={`n${i === cols.length - 1 ? ' mut' : ''}`}>
                        {v.text + v.short || <span className="mut">0</span>}
                      </td>
                    );
                  })}
                  {(() => {
                    const a = cnt([s.id], cols[cols.length - 2] ?? ''),
                      b = cnt([s.id], cols[cols.length - 3] ?? '');
                    const dd = a.text + a.short - (b.text + b.short);
                    return <td className={`n ${dd > 0 ? 'grn' : dd < 0 ? 'red' : 'mut'}`}>{dd > 0 ? `+${dd}` : dd}</td>;
                  })()}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="xs mut" style={{ marginTop: 8 }}>
        네이버 방문자 리뷰를 작성일 기준으로 {unit === 'week' ? '월~일 한 주' : unit === 'month' ? '한 달' : '한 해'}씩 센 숫자예요. 흐린 막대는 아직 끝나지 않은 기간이라 &quot;같은 기간&quot; 비교를 따로
        보여드려요. 리뷰가 수집되거나 붙여넣으면 바로 반영돼요.
      </div>
    </div>
  );
}

interface ReviewAi {
  at: string;
  days: number;
  total: number;
  stats: { n: number; pos: number; neg: number; mix: number; neu: number; topics: Record<string, [number, number]> };
  summary: string;
  praise: string[];
  complaints: { text: string; n: number }[];
  actions: string[];
}

/** AI 리뷰 분석 카드: 매장(또는 전체) 최근 30일 칭찬 · 불만 · 할 일. 서버가 매일 06:30 에 일주일 지난 것을 다시 만든다 */
function AiAnalysis({ storeId, name }: { storeId: string; name?: string }) {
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
  const pct = (v: number) => (st?.n ? Math.round((v / st.n) * 100) : 0);
  const topics = st
    ? Object.entries(st.topics)
        .sort((x, y) => y[1][0] - x[1][0])
        .slice(0, 10)
    : [];
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3>
        AI 리뷰 분석 · {name ?? '전체 매장'}{' '}
        <span className="r row" style={{ gap: 8, alignItems: 'center' }}>
          {a && <span className="xs mut">최근 {a.days}일 리뷰 {a.total}건 · {new Date(a.at).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>}
          <button className="btn sm" disabled={!d || d.running} onClick={() => void start()}>
            {d?.running ? '분석하는 중…' : a ? '다시 분석' : '지금 분석'}
          </button>
        </span>
      </h3>
      {!d ? (
        <SkList rows={3} avatar={false} title={false} card={false} />
      ) : !a ? (
        <div className="empty">{d.running ? 'AI 가 리뷰를 읽고 있어요…' : '아직 분석이 없어요. [지금 분석]을 누르거나 내일 아침 06:30 에 자동으로 만들어져요.'}</div>
      ) : (
        <>
          <div className="sm" style={{ marginBottom: 10, lineHeight: 1.6 }}>{a.summary}</div>
          {st && st.n > 0 && (
            <div className="row wrap" style={{ gap: 6, marginBottom: 10 }}>
              <span className="tag grn">긍정 {st.pos} ({pct(st.pos)}%)</span>
              <span className="tag yel">아쉬움 {st.mix} ({pct(st.mix)}%)</span>
              <span className="tag red">부정 {st.neg} ({pct(st.neg)}%)</span>
              <span className="tag">중립 {st.neu}</span>
            </div>
          )}
          <div className="grid g3">
            <div>
              <b className="sm grn">칭찬</b>
              <ul className="sm" style={{ margin: '6px 0 0 16px' }}>
                {a.praise.length ? a.praise.map((x) => <li key={x}>{x}</li>) : <li className="mut">—</li>}
              </ul>
            </div>
            <div>
              <b className="sm red">불만 · 아쉬움</b>
              <ul className="sm" style={{ margin: '6px 0 0 16px' }}>
                {a.complaints.length ? (
                  a.complaints.map((x) => (
                    <li key={x.text}>
                      {x.text}
                      {x.n ? <span className="mut"> · {x.n}건</span> : null}
                    </li>
                  ))
                ) : (
                  <li className="mut">반복되는 불만이 없어요</li>
                )}
              </ul>
            </div>
            <div>
              <b className="sm blu">해 볼 일</b>
              <ul className="sm" style={{ margin: '6px 0 0 16px' }}>
                {a.actions.length ? a.actions.map((x) => <li key={x}>{x}</li>) : <li className="mut">—</li>}
              </ul>
            </div>
          </div>
          {topics.length > 0 && (
            <div className="row wrap" style={{ gap: 6, marginTop: 12 }}>
              <span className="xs mut">주제</span>
              {topics.map(([t, [n, bad]]) => (
                <span key={t} className={`tag ${bad * 2 >= n ? 'red' : ''}`} title={`언급 ${n}건 · 불만 ${bad}건`}>
                  {t} <b>{n}</b>
                  {bad ? <span className="red"> · {bad}</span> : null}
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** 리뷰 분석 (기존 mktAnalysis + rvSentView) */
function Analysis({ stores, all, per, onTab }: { stores: Store[]; all: Store[]; per: MktStoreRow[]; onTab: (t: string) => void }) {
  const [mode, setMode] = useState<'day' | 'month' | 'year'>('month');
  const [sf, setSf] = useState('');
  const [sent, setSent] = useState<'pos' | 'neg' | 'neu'>('pos');
  const sfName = all.find((s) => s.id === sf)?.name;
  const [items, setItems] = useState<InboxItem[] | null>(null);
  useEffect(() => {
    setItems(null);
    api<InboxItem[]>(`mkt/inbox?ch=nv&f=all&limit=500${sf ? `&storeId=${sf}` : ''}`)
      .then(setItems)
      .catch(() => setItems([]));
  }, [sf]);
  const L = items ?? [];
  const per2 = (k: 'pos' | 'neg' | 'neu') => L.filter((x) => x.sent === k);
  // 기간별 리뷰 수 · 긍정 / 부정
  const bucket = (iso: string | null) => {
    const d = iso ? new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10) : '';
    return mode === 'day' ? d : mode === 'month' ? d.slice(0, 7) : d.slice(0, 4);
  };
  const B = new Map<string, { n: number; pos: number; neg: number }>();
  for (const x of L) {
    const k = bucket(x.at);
    if (!k) continue;
    const v = B.get(k) ?? { n: 0, pos: 0, neg: 0 };
    v.n++;
    if (x.sent === 'pos') v.pos++;
    if (x.sent === 'neg') v.neg++;
    B.set(k, v);
  }
  const keys = [...B.keys()].sort().slice(mode === 'day' ? -30 : -12);
  const words = new Map<string, number>();
  for (const x of L) for (const w of [...x.pos, ...x.neg]) words.set(w, (words.get(w) ?? 0) + 1);
  const top = [...words.entries()].sort((a, b) => b[1] - a[1]).slice(0, 18);
  const name = (id: string | null) => all.find((s) => s.id === id)?.name ?? '';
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
      </div>
      <AiAnalysis storeId={sf} name={sfName} />
      <div className="grid g2" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
        <div className="card">
          <h3>
            리뷰 수 · 긍정/부정 <span className="r mut sm">수집된 리뷰 {L.length}건 기준</span>
          </h3>
          {items === null ? (
            <SkChart h={190} title={false} />
          ) : keys.length ? (
            <CountChart
              labels={keys.map((k) => (mode === 'day' ? k.slice(5).replace('-', '/') : mode === 'month' ? `${Number(k.slice(5))}월` : k))}
              series={[
                { name: '리뷰', color: '#5aa9ff', data: keys.map((k) => B.get(k)?.n ?? 0) },
                { name: '긍정', color: '#3ecf8e', data: keys.map((k) => B.get(k)?.pos ?? 0) },
                { name: '부정', color: '#e5432f', data: keys.map((k) => B.get(k)?.neg ?? 0) },
              ]}
              hgt={190}
              unit="건"
            />
          ) : (
            <div className="empty">아직 수집된 리뷰가 없습니다. 위 &apos;리뷰 붙여넣기&apos;로 넣을 수 있어요.</div>
          )}
        </div>
        <div className="card">
          <h3>자주 나온 표현</h3>
          {items === null ? (
            <SkList rows={4} avatar={false} title={false} card={false} />
          ) : top.length ? (
            <div className="row wrap" style={{ gap: 6 }}>
              {top.map(([w, c]) => (
                <span key={w} className="tag">
                  {w} <b>{c}</b>
                </span>
              ))}
            </div>
          ) : (
            <div className="empty">—</div>
          )}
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
              {stores.map((s) => {
                const p = per.find((x) => x.storeId === s.id);
                return (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="n">{p?.total ?? 0}</td>
                    <td className={`n ${p?.neg ? 'red' : ''}`}>{p?.neg ?? 0}</td>
                    <td className="n">{p ? p.total - p.posted : 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h3>
            네이버 리뷰 현황 <span className="r mut sm">마지막 지표 기준</span>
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
              {per.map((p) => (
                <tr key={p.storeId}>
                  <td>{p.name}</td>
                  <td className="sm">{p.latest ? p.latest.slice(5).replace('-', '/') : '—'}</td>
                  <td className="n">{p.rating ?? '—'}</td>
                  <td className="n">{n0(p.visitorReviews)}</td>
                  <td className="n">{n0(p.blogReviews)}</td>
                  <td className="n">{p.new30}</td>
                </tr>
              ))}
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
              {l} <b className={c}>{per2(k).length}</b>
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
        {items === null ? (
          <SkList rows={4} avatar={false} title={false} card={false} />
        ) : per2(sent).length ? (
          per2(sent)
            .slice(0, 60)
            .map((x) => (
              <div key={x.id} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                <div className="xs mut">
                  {name(x.storeId)} · {x.author ?? '익명'}
                  {x.rating ? ` · ★${x.rating}` : ''} · {x.at ? new Date(x.at).toLocaleDateString('ko-KR') : ''}
                </div>
                <div className="sm" style={{ marginTop: 3, whiteSpace: 'pre-wrap' }}>
                  <Hi t={x.body} pos={x.pos} neg={x.neg} />
                </div>
              </div>
            ))
        ) : (
          <div className="empty">{sent === 'neg' ? '부정 리뷰가 없어요' : '해당 리뷰가 없어요'}</div>
        )}
      </div>
    </>
  );
}

export function NaverTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<'table' | 'day' | 'week' | 'year'>('table');
  const [imp, setImp] = useState(false);
  const { d, ready, reload } = useMktSummary();
  const [recent, setRecent] = useState<InboxItem[] | null>(null); // null: 아직 못 받음
  const open = openStores(rows);
  const S = open.filter((s) => placeIdOf(s) || d?.stores.some((p) => p.storeId === s.id && p.total));
  const scope = sel ? S.filter((s) => s.id === sel) : S;
  const td = today();
  const dates = snsDates(mode === 'table' ? 'day' : mode);
  const selName = sel ? S.find((s) => s.id === sel)?.name : '전체';
  const per = useMemo(() => (d?.stores ?? []).filter((p) => S.some((s) => s.id === p.storeId)), [d, S]);
  const P = sel ? per.filter((p) => p.storeId === sel) : per;
  const sum = (f: (p: MktStoreRow) => number | null) => {
    const v = P.map(f).filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) : null;
  };
  useEffect(() => {
    api<InboxItem[]>(`mkt/inbox?ch=nv&f=all&limit=8${sel ? `&storeId=${sel}` : ''}`)
      .then(setRecent)
      .catch(() => setRecent([]));
  }, [sel, d]);
  const n30 = sum((p) => p.new30) ?? 0;
  const pos30 = sum((p) => p.pos) ?? 0;
  const neg30 = sum((p) => p.neg) ?? 0;
  const todo = sum((p) => p.todo) ?? 0;
  // 날짜별: 매장 지표 시계열을 날짜로 합친다
  const byDate = new Map<string, { v: number; b: number }>();
  for (const p of P)
    for (const x of p.series) {
      const o = byDate.get(x.date) ?? { v: 0, b: 0 };
      o.v += x.visitorReviews ?? 0;
      o.b += x.blogReviews ?? 0;
      byDate.set(x.date, o);
    }
  const sname = (id: string | null) => S.find((s) => s.id === id)?.name ?? '';

  if (!ready) return <MktSkel />;
  return (
    <>
      <SyncBar sync={d?.lastSync} onReload={reload} />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <StoreSeg list={S.map((s) => [s.id, s.name])} cur={sel} onPick={setSel} />
        <span className="grow" />
        <button className="btn sm" onClick={() => setImp(true)}>
          리뷰 붙여넣기
        </button>
      </div>
      <div className="grid g4">
        <KpiBox
          l="방문자 리뷰 (네이버)"
          v={n0(sum((p) => p.visitorReviews))}
          s={
            <>
              오늘 {sum((p) => p.today) ?? <Stacking />} · 7일 {sum((p) => p.d7) ?? <Stacking />}
            </>
          }
        />
        <KpiBox l="블로그 리뷰" v={n0(sum((p) => p.blogReviews))} s={<>마지막 지표 기준</>} />
        <KpiBox
          l="평균 별점"
          v={(() => {
            const r = P.map((p) => p.rating).filter((x): x is number => x != null);
            return r.length ? (r.reduce((a, b) => a + b, 0) / r.length).toFixed(2) : '—';
          })()}
          s="별점 비공개 매장은 빠져요"
        />
        <KpiBox
          l="최근 30일 새 리뷰"
          v={`${n30}건`}
          s={
            <>
              <span className="grn">긍정 {n30 ? Math.round((pos30 / n30) * 100) : 0}%</span> · <span className={neg30 ? 'red' : 'mut'}>부정 {neg30}건</span> · 답글 필요 {todo}건
            </>
          }
        />
      </div>
      <RvGrowth scope={scope} sel={sel} onPick={setSel} />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          매장별 네이버 리뷰 <span className="r mut sm">방문자 · 블로그 리뷰 수와 별점은 마지막 지표, 새 리뷰는 수집한 리뷰 기준</span>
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
              {S.map((s) => {
                const p = per.find((x) => x.storeId === s.id);
                const sp = (p?.series ?? []).map((x) => x.visitorReviews).filter((x): x is number => x != null);
                return (
                  <tr key={s.id} style={sel === s.id ? { background: 'var(--bg3)' } : undefined}>
                    <td>
                      <a href="#" className="blu" onClick={(e) => (e.preventDefault(), setSel(s.id))}>
                        {s.name}
                      </a>
                    </td>
                    <td className="n b">{n0(p?.visitorReviews)}</td>
                    <td className="n">{p?.today == null ? <span className="mut">—</span> : p.today > 0 ? <span className="grn">+{p.today}</span> : p.today}</td>
                    <td className="n">{p?.d7 == null ? <span className="mut">—</span> : p.d7 > 0 ? <span className="grn">+{p.d7}</span> : p.d7}</td>
                    <td className="n">{n0(p?.blogReviews)}</td>
                    <td className="n">{p?.rating ?? <span className="mut">비공개</span>}</td>
                    <td className="n">{p?.new7 ?? 0}</td>
                    <td className="n">{p?.new30 ?? 0}</td>
                    <td className="n grn">{p?.pos ?? 0}</td>
                    <td className={`n ${p?.neg ? 'red' : ''}`}>{p?.neg ?? 0}</td>
                    <td className="n">{p?.replyRate == null ? '—' : `${p.replyRate}%`}</td>
                    <td className="sm">{p?.latest ? p.latest.slice(5).replace('-', '/') : '—'}</td>
                    <td>
                      {sp.length > 1 && (
                        <svg width="60" height="18" viewBox="0 0 60 18">
                          <polyline
                            fill="none"
                            stroke="#e5432f"
                            strokeWidth="1.5"
                            points={sp
                              .map((v, i) => {
                                const mn = Math.min(...sp),
                                  mx = Math.max(...sp);
                                return `${(i / (sp.length - 1)) * 58 + 1},${17 - ((v - mn) / (mx - mn || 1)) * 16}`;
                              })
                              .join(' ')}
                          />
                        </svg>
                      )}
                    </td>
                    <td>
                      {placeUrl(s) && (
                        <a className="xs blu" href={placeUrl(s)} target="_blank" rel="noreferrer">
                          열기 ↗
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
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
          byDate.size ? (
            <div className="tw">
              <table>
                <tbody>
                  <tr>
                    <th>날짜</th>
                    <th className="n">방문자 리뷰</th>
                    <th className="n">증가</th>
                    <th className="n">블로그</th>
                  </tr>
                  {[...byDate.entries()]
                    .sort((a, b) => b[0].localeCompare(a[0]))
                    .map(([dt, v], i, arr) => (
                      <tr key={dt}>
                        <td>{dt.slice(5).replace('-', '/')}</td>
                        <td className="n">{n0(v.v)}</td>
                        <td className="n">{arr[i + 1] ? v.v - arr[i + 1][1].v : '—'}</td>
                        <td className="n">{n0(v.b)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">아직 쌓인 날짜가 없어요</div>
          )
        ) : (
          <CountChart
            labels={dates.map((x) => dLab(x, mode))}
            series={[
              { name: `${selName} 방문자 리뷰`, color: '#e5432f', data: dates.map((x) => byDate.get(x)?.v ?? null) },
              { name: '블로그 리뷰', color: '#5aa9ff', data: dates.map((x) => byDate.get(x)?.b ?? null) },
            ]}
            hgt={190}
            unit="건"
          />
        )}
        <div className="xs mut" style={{ marginTop: 6 }}>
          {td.slice(5).replace('-', '/')} 기준 최근 14일 지표 · 오늘 증가 = 어제 마지막 숫자와 비교.
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          최근 리뷰{' '}
          <span className="r">
            <a href="#" className="sm blu" onClick={(e) => (e.preventDefault(), onTab('reply'))}>
              댓글 관리로 →
            </a>
          </span>
        </h3>
        {recent === null ? (
          <SkList rows={4} avatar={false} title={false} card={false} />
        ) : recent.length ? (
          recent.map((x) => (
            <div key={x.id} style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <div className="xs mut">
                {sname(x.storeId)} · {x.author ?? '익명'} · {x.at ? new Date(x.at).toLocaleDateString('ko-KR') : ''}{' '}
                {x.replyStatus === 'posted' ? <span className="tag grn">답글 있음</span> : <span className="tag">답글 필요</span>}
              </div>
              <div className="sm" style={{ marginTop: 2 }}>
                <Hi t={x.body} pos={x.pos} neg={x.neg} />
              </div>
            </div>
          ))
        ) : (
          <div className="empty">리뷰 없음</div>
        )}
      </div>
      <div style={{ marginTop: 14 }}>
        <Analysis stores={open} all={(rows ?? []).filter((s) => s.type !== 'PARTNER')} per={per} onTab={onTab} />
      </div>
      {imp && (
        <ImportReviews
          stores={open}
          cur={sel}
          onClose={() => setImp(false)}
          onDone={() => {
            setImp(false);
            reload();
          }}
        />
      )}
    </>
  );
}

/**
 * 리뷰 붙여넣기: 엑셀 · 구글 시트에서 복사한 표(탭 구분) 또는 CSV.
 * 열: 작성일, 작성자, 본문, 별점(선택), 답글(선택). 첫 줄이 머리글이면 건너뛴다.
 */
function ImportReviews({ stores, cur, onClose, onDone }: { stores: Store[]; cur: string; onClose: () => void; onDone: () => void }) {
  const [storeId, setStoreId] = useState(cur || stores[0]?.id || '');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => {
    const L = text
      .split(/\r?\n/)
      .map((l) => (l.includes('\t') ? l.split('\t') : l.split(',')).map((c) => c.trim().replace(/^"|"$/g, '')))
      .filter((c) => c.some(Boolean));
    if (L[0] && !/\d{4}[-./]\d{1,2}/.test(L[0][0] ?? '')) L.shift();
    return L.map((c) => {
      const m = (c[0] ?? '').match(/(\d{4})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})/);
      const r = Number(c[3]);
      return {
        writtenAt: m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T12:00:00+09:00` : undefined,
        author: c[1] || undefined,
        body: c[2] ?? '',
        rating: r >= 1 && r <= 5 ? r : undefined,
        replyBody: c[4] || undefined,
      };
    }).filter((r) => r.body);
  }, [text]);
  const go = async () => {
    if (!storeId) return toast('매장을 골라 주세요');
    if (!rows.length) return toast('붙여넣은 리뷰가 없어요');
    setBusy(true);
    try {
      let added = 0,
        skipped = 0;
      for (let i = 0; i < rows.length; i += 500) {
        const r = await api<{ added: number; skipped: number }>('mkt/reviews/import', { body: { storeId, rows: rows.slice(i, i + 500) } });
        added += r.added;
        skipped += r.skipped;
      }
      toast(`${added}건을 넣었어요${skipped ? ` · 이미 있는 ${skipped}건은 건너뜀` : ''}`);
      onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose}>
      <h2>리뷰 붙여넣기</h2>
      <div className="fg">
        <div>
          <label>매장</label>
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {stores.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>
            리뷰 표 <span className="xs mut">작성일 · 작성자 · 본문 · 별점 · 답글 순서 (엑셀 · 구글 시트에서 복사)</span>
          </label>
          <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)} placeholder={'2026-12-01\t김**\t쭈꾸미 너무 맛있어요\t5\t감사합니다!'} />
        </div>
        <div className="xs mut">읽은 리뷰 {rows.length}건 · 같은 리뷰(작성자 · 날짜 · 본문이 같으면)는 한 번만 들어가요. 답글이 있는 리뷰는 &apos;게시됨&apos;으로 들어가요.</div>
      </div>
      <div className="row" style={{ marginTop: 16, gap: 8 }}>
        <span className="grow" />
        <button className="btn" onClick={onClose}>
          취소
        </button>
        <button className="btn pri" disabled={busy || !rows.length} onClick={go}>
          {rows.length}건 넣기
        </button>
      </div>
    </Modal>
  );
}
