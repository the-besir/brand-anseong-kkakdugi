'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { TbPanel, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { md, opStores, wonF, wonM, type DlvRow, type Store } from './lib';
import { CompErr, CompSk } from './ui-n';

/* =====================================================================
 * 배달 2차: "어느 매장이 배달에 기대고 있고, 배달앱 평점은 어디가 처지나"를 먼저.
 *   ① 윗부분 왼쪽: 최근 30일 배달 비중(큰 숫자, 브랜드 전체 = 배달 합 ÷ 매출 합) · 오른 매장 · 내린 매장
 *      · 배달 매출 · 포장 매출 · 배민 · 쿠팡이츠 평균 평점 · 평점이 빈 매장
 *      윗부분 오른쪽(선택지 comp_dlv): A 배달 비중 막대 | B 매출 구성 | C 평점 판
 *   ② 매장별 배달 · 포장 · 평점: 평점은 그 자리에서 적는다 (칸을 나오면 저장, 옛 화면과 같은 PUT comp/dlv/:id)
 * 데이터: comp/dlv (POS 일별 상세 최근 30일 · 이전 30일 비중 · 평점 기록). 금액은 원 단위로 온다.
 * 배달 비중이 오르내린 것은 좋고 나쁨이 아니라서 색 대신 회색 화살표로만 적는다.
 * ===================================================================== */

const HIGH = 30; // 배달 비중이 이 % 이상이면 '배달 많음'
const LOW = 4.6; // 평점이 이 아래면 '평점 낮음' (데모 평점은 4.4 ~ 5.0)
type Key = 'baemin' | 'coupang';
const APP: Record<Key, string> = { baemin: '배민', coupang: '쿠팡이츠' };

function model(op: Store[], rows: Record<string, DlvRow>) {
  const R = op.map((s) => {
    const r = rows[s.id] ?? null;
    const has = !!r?.days;
    const diff = r?.share != null && r.prevShare != null ? Math.round((r.share - r.prevShare) * 10) / 10 : null;
    return { s, r, has, diff };
  });
  const H = R.filter((x) => x.has);
  const T = H.reduce((a, x) => a + x.r!.total, 0);
  const Dl = H.reduce((a, x) => a + x.r!.delivery, 0);
  const Tk = H.reduce((a, x) => a + x.r!.takeout, 0);
  const avg = (k: Key) => {
    const L = H.map((x) => x.r!.rating?.[k]).filter((v): v is number => v != null);
    return { v: L.length ? L.reduce((a, v) => a + v, 0) / L.length : null, n: L.length };
  };
  const sorted = [...R].sort((a, b) => (b.r?.share ?? -1) - (a.r?.share ?? -1));
  return {
    R,
    H,
    sorted,
    T,
    Dl,
    Tk,
    share: T ? (Dl / T) * 100 : null,
    up: H.filter((x) => (x.diff ?? 0) > 0).length,
    down: H.filter((x) => (x.diff ?? 0) < 0).length,
    bm: avg('baemin'),
    cp: avg('coupang'),
    noRate: H.filter((x) => x.r!.rating?.baemin == null || x.r!.rating?.coupang == null).length,
    high: H.filter((x) => (x.r!.share ?? 0) >= HIGH).length,
    low: H.filter((x) => [x.r!.rating?.baemin, x.r!.rating?.coupang].some((v) => v != null && v < LOW)).length,
  };
}
type M = ReturnType<typeof model>;
type Row = M['R'][number];

/** 회색 화살표와 %p */
function Pp({ v }: { v: number | null }) {
  if (v == null) return <span className="tb-comp-pp">—</span>;
  return (
    <span className="tb-comp-pp">
      {v ? (
        <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
          <path d={v > 0 ? 'M4 1l3.5 6h-7z' : 'M4 7L.5 1h7z'} />
        </svg>
      ) : null}
      <span className="tb-sr">{v > 0 ? '오름' : v < 0 ? '내림' : '그대로'}</span>
      {Math.abs(v).toFixed(1)}%p
    </span>
  );
}
const rt = (v: number | null | undefined) => (v == null ? '—' : v.toFixed(1));

/* ---------- 윗부분 왼쪽 ---------- */
function DlvK({ m, from, to }: { m: M; from: string; to: string }) {
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        최근 30일 배달 비중<TbTag>{`${md(from)} ~ ${md(to)}`}</TbTag>
      </p>
      <p className="tb-hero-v">
        {m.share == null ? '—' : m.share.toFixed(1)}
        {m.share == null ? null : <span className="tb-u">%</span>}
      </p>
      <p className="tb-hero-d">
        {m.H.length ? (
          <>
            {m.high ? <TbTag tone="warn">배달 많음 {m.high}곳</TbTag> : null}
            <span>
              이전 30일보다 오름 {m.up} · 내림 {m.down}
            </span>
          </>
        ) : (
          <span>POS 일별 상세가 들어온 매장이 없어요</span>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>배달 매출</dt>
          <dd>
            <span>매장 {m.H.length}곳</span>
            {wonM(m.Dl)}
          </dd>
        </div>
        <div>
          <dt>포장 매출</dt>
          <dd>
            <span>{m.T ? `${((m.Tk / m.T) * 100).toFixed(1)}%` : ''}</span>
            {wonM(m.Tk)}
          </dd>
        </div>
        <div>
          <dt>배민 · 쿠팡이츠 평균 평점</dt>
          <dd>
            {rt(m.bm.v)} · {rt(m.cp.v)}
          </dd>
        </div>
        <div>
          <dt>평점이 빈 매장</dt>
          <dd className={m.noRate ? 'tb-comp-warn' : ''}>{m.noRate ? `${m.noRate}곳` : '없어요'}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 배달 비중 막대 ---------- */
function ShareBars({ m }: { m: M }) {
  const top = Math.max(10, ...m.H.flatMap((x) => [x.r!.share ?? 0, x.r!.prevShare ?? 0]));
  const max = Math.ceil((top * 1.05) / 10) * 10;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장별 배달 비중</h2>
        <p>
          큰 순 · 세로 눈금 = 이전 30일 · 점선 = 브랜드 전체 {m.share == null ? '—' : `${m.share.toFixed(1)}%`}
        </p>
      </header>
      <div className="tb-comp-sh" role="list">
        {m.sorted.map((x) => (
          <div key={x.s.id} role="listitem" className={`tb-comp-sh-r ${x.has ? '' : 'is-off'}`}>
            <span className="n">{storeShort(x.s.name)}</span>
            <span className="b">
              {x.has && x.r!.share != null ? (
                <>
                  <i className={`f ${x.r!.share >= HIGH ? 'is-high' : ''}`} style={{ width: `${(x.r!.share / max) * 100}%` }} />
                  {x.r!.prevShare != null ? <i className="p" style={{ left: `${(x.r!.prevShare / max) * 100}%` }} title={`이전 30일 ${x.r!.prevShare}%`} /> : null}
                  {m.share != null ? <i className="a" style={{ left: `${(m.share / max) * 100}%` }} /> : null}
                </>
              ) : (
                <em>{x.s.status === 'PREPARING' ? '오픈 전' : 'POS 상세 없음'}</em>
              )}
            </span>
            <span className="v">{x.r?.share != null ? `${x.r.share.toFixed(1)}%` : '—'}</span>
            <span className="d">{x.has ? <Pp v={x.diff} /> : null}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 매출 구성 ---------- */
function Mix({ m }: { m: M }) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장별 매출 구성</h2>
        <p>최근 30일 · 배달 비중 큰 순</p>
      </header>
      <div className="tb-comp-mix" role="list">
        {m.sorted.map((x) => {
          const r = x.r;
          const d = r && r.total ? (r.delivery / r.total) * 100 : 0;
          const t = r && r.total ? (r.takeout / r.total) * 100 : 0;
          return (
            <div key={x.s.id} role="listitem" className={`tb-comp-mix-r ${x.has ? '' : 'is-off'}`}>
              <span className="n">{storeShort(x.s.name)}</span>
              {x.has ? (
                <span className="b" role="img" aria-label={`배달 ${d.toFixed(0)}%, 포장 ${t.toFixed(0)}%, 매장 식사 ${(100 - d - t).toFixed(0)}%`}>
                  <i className="d" style={{ flexGrow: d }}>
                    {d >= 12 ? `${d.toFixed(0)}%` : null}
                  </i>
                  <i className="t" style={{ flexGrow: t }}>
                    {t >= 12 ? `${t.toFixed(0)}%` : null}
                  </i>
                  <i className="h" style={{ flexGrow: Math.max(0, 100 - d - t) }}>
                    {100 - d - t >= 12 ? `${(100 - d - t).toFixed(0)}%` : null}
                  </i>
                </span>
              ) : (
                <span className="b is-off">
                  <em>{x.s.status === 'PREPARING' ? '오픈 전' : 'POS 상세 없음'}</em>
                </span>
              )}
              <span className="v">{x.has ? wonF(r!.total) : '—'}</span>
            </div>
          );
        })}
      </div>
      <p className="tb-legend tb-comp-mix-k">
        <span>
          <i className="tb-sw tb-comp-sw-d" />
          배달
        </span>
        <span>
          <i className="tb-sw tb-comp-sw-t" />
          포장
        </span>
        <span>
          <i className="tb-sw tb-comp-sw-h" />
          매장 식사 · 그 밖
        </span>
        <span>오른쪽 = 30일 매출</span>
      </p>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 평점 판 ---------- */
function Rates({ m }: { m: M }) {
  const L = [...m.H].sort((a, b) => {
    const lo = (x: Row) => Math.min(x.r!.rating?.baemin ?? 9, x.r!.rating?.coupang ?? 9);
    return lo(a) - lo(b);
  });
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>배달앱 평점 판</h2>
        <p>낮은 순 · {LOW} 아래와 빈 칸은 색으로</p>
      </header>
      <div className="tb-comp-rate">
        {L.map((x) => {
          const g = x.r!.rating;
          return (
            <div key={x.s.id} className="tb-comp-rate-c">
              <p className="n">{storeShort(x.s.name)}</p>
              {(['baemin', 'coupang'] as Key[]).map((k) => {
                const v = g?.[k] ?? null;
                return (
                  <p key={k} className={`s ${v == null ? 'is-none' : v < LOW ? 'is-low' : ''}`}>
                    <span>{APP[k]}</span>
                    {v == null ? '안 적음' : v.toFixed(1)}
                  </p>
                );
              })}
              <p className="a">{g?.at ? `${md(g.at)} 기록` : '기록 없음'}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 매장별 배달 · 포장 · 평점 ---------- */
function Table({ m, from, to, onSave }: { m: M; from: string; to: string; onSave: (s: Store, k: Key, raw: string) => Promise<boolean> }) {
  return (
    <TbPanel title="매장별 배달 · 포장 · 평점" note={`${md(from)} ~ ${md(to)} POS · 이전 30일과 비교 · 평점은 칸을 고치고 나오면 저장돼요`}>
      <div className="tb-comp-dt" role="table" aria-label="매장별 배달 · 포장 · 평점">
        <div className="tb-comp-dt-h" role="row">
          <span role="columnheader">매장</span>
          <span role="columnheader" className="r">매출</span>
          <span role="columnheader" className="r">배달</span>
          <span role="columnheader" className="r">배달 비중</span>
          <span role="columnheader" className="r">이전 30일</span>
          <span role="columnheader" className="r">포장</span>
          <span role="columnheader" className="r">배민 평점</span>
          <span role="columnheader" className="r">쿠팡이츠 평점</span>
        </div>
        {m.R.map((x) => {
          const r = x.r;
          return (
            <div key={x.s.id} role="row" className="tb-comp-dt-r">
              <span role="cell" className="n">
                <b>{storeShort(x.s.name)}</b>
                {r?.rating?.at ? <em>평점 {md(r.rating.at)} 기록</em> : null}
              </span>
              <span role="cell" className="v">
                {x.has ? wonF(r!.total) : <em>{x.s.status === 'PREPARING' ? '오픈 전' : 'POS 상세 없음'}</em>}
              </span>
              <span role="cell" className="v">{x.has ? wonF(r!.delivery) : '—'}</span>
              <span role="cell" className="v">
                <b>{r?.share != null ? `${r.share.toFixed(1)}%` : '—'}</b>
                {r?.share != null && r.share >= HIGH ? <span className="tb-lv is-warn">배달 많음</span> : null}
              </span>
              <span role="cell" className="v">
                {r?.prevShare != null ? `${r.prevShare.toFixed(1)}%` : '—'}
                {x.diff ? <Pp v={x.diff} /> : null}
              </span>
              <span role="cell" className="v">{x.has ? wonF(r!.takeout) : '—'}</span>
              {(['baemin', 'coupang'] as Key[]).map((k) => {
                const cur = r?.rating?.[k] ?? null;
                return (
                  <span key={k} role="cell" className="i">
                    <input
                      key={`${x.s.id}-${k}-${cur ?? ''}`}
                      className={`tb-in ${cur != null && cur < LOW ? 'is-low' : ''}`}
                      aria-label={`${storeShort(x.s.name)} ${APP[k]} 평점`}
                      inputMode="decimal"
                      defaultValue={cur ?? ''}
                      placeholder="—"
                      onBlur={async (e) => {
                        const el = e.target;
                        // 저장 못 한 값(범위 밖 · 실패)은 저장된 값으로 되돌린다
                        if (!(await onSave(x.s, k, el.value))) el.value = cur == null ? '' : String(cur);
                      }}
                      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                    />
                  </span>
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="tb-foot">
        배달 · 포장은 POS 일별 상세(키움 · 오케이포스)에서 나와요. 배민 · 쿠팡이츠 평점은 사장님 앱에서만 정확히 보여서 직접 적어 두는 칸이에요(적은 날짜가 기록돼요). 배달 비중이 {HIGH}%
        넘는 매장은 배달앱 리뷰 · 광고비도 함께 챙겨 주세요.
      </p>
    </TbPanel>
  );
}

export function DlvN({ stores, storesErr, onRetryStores }: { stores: Store[] | null; storesErr: string | null; onRetryStores: () => void }) {
  const v = useOption('comp_dlv');
  const [d, setD] = useState<{ from: string; to: string; rows: Record<string, DlvRow> } | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    setReady(false);
    api<{ from: string; to: string; rows: DlvRow[] }>('comp/dlv')
      .then((r) => setD({ ...r, rows: Object.fromEntries(r.rows.map((x) => [x.storeId, x])) }))
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message);
      })
      .finally(() => setReady(true));
  }, []);
  useEffect(load, [load]);

  const op = useMemo(() => opStores(stores ?? []), [stores]);
  const m = useMemo(() => (d ? model(op, d.rows) : null), [op, d]);

  // 평점 저장: 옛 화면과 같은 규칙 (빈 칸 = 지우기, 0 ~ 5)
  const save = async (s: Store, key: Key, raw: string) => {
    const cur = d?.rows[s.id]?.rating?.[key] ?? null;
    const v = raw.trim() === '' ? null : Number(raw);
    if (v === cur) return true;
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 5)) {
      toast('평점은 0 ~ 5 사이로 적어 주세요');
      return false;
    }
    try {
      const rating = await api<DlvRow['rating']>(`comp/dlv/${s.id}`, { method: 'PUT', body: { [key]: v } });
      setD((x) => (x ? { ...x, rows: { ...x.rows, [s.id]: { ...(x.rows[s.id] as DlvRow), rating } } } : x));
      toast(`${storeShort(s.name)} ${APP[key]} 평점을 저장했어요`);
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };

  if (storesErr) return <CompErr title="배달" msg={`매장 목록을 불러오지 못했어요. ${storesErr}`} onRetry={onRetryStores} />;
  if (!stores || !ready) return <CompSk label="배달 현황을 불러오는 중" rows={8} />;
  if (err || !d || !m) return <CompErr title="배달" msg={`배달 현황을 불러오지 못했어요. ${err ?? ''}`} onRetry={load} />;
  if (!op.length)
    return (
      <TbPanel title="배달">
        <p className="tb-empty">운영 중인 매장이 없어요</p>
      </TbPanel>
    );
  return (
    <div className="tb-stack tb-comp-dlv">
      <section className="tb-panel tb-hero tb-comp-hero">
        <DlvK m={m} from={d.from} to={d.to} />
        {v === 'b' ? <Mix m={m} /> : v === 'c' ? <Rates m={m} /> : <ShareBars m={m} />}
      </section>
      <Table m={m} from={d.from} to={d.to} onSave={save} />
    </div>
  );
}
