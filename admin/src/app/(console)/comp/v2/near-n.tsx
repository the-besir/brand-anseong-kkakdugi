'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Icon, TbPanel, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { brandOf, distS, dtShort, manS, opStores, sleep, type NearPlace, type Scan, type Store } from './lib';
import { CompErr, CompSk, TopActs } from './ui-n';

/* =====================================================================
 * 우리 매장 주변 경쟁점 2차: "어느 매장이 경쟁에 가장 많이 둘러싸여 있나"를 먼저.
 *   ① 윗부분 왼쪽: 반경 안 직접 경쟁점 수(큰 숫자) · 매장 상태 막대(경쟁 셈 · 경쟁 있음 · 직접 경쟁 없음)
 *      · 가장 많은 매장 · 가장 가까운 직접 경쟁점 · 자주 마주치는 브랜드 · 아직 찾지 않은 매장
 *      윗부분 오른쪽(선택지 comp_near): A 거리 띠 | B 매장별 막대 | C 브랜드별
 *   ② 매장별 주변 가게: 왼쪽 매장 목록 · 오른쪽 고른 매장의 가게(거리 · 이름 → 네이버 플레이스 · 건물 매출). 찾기 · 다시 찾기
 *   제목 줄 오른쪽: 전체 매장 찾기 (맥미니에 맡기고 끝나는 대로 센다)
 * API 와 찾는 방법은 옛 화면과 같다: comp/near · POST comp/near/:id · comp/near/jobs/:jobId (4초마다 묻고 8분이면 멈춘다)
 * ===================================================================== */

type Lv = 'risk' | 'warn' | 'ok' | 'none';
const LV: Record<Lv, string> = { risk: '경쟁 셈', warn: '보통', ok: '덜함', none: '아직 안 찾음' };
const SHOW = 8;

/**
 * 경쟁 세기: 직접 경쟁점마다 가까울수록 크게 더한다 (매장 바로 앞 1 · 반경 끝 0).
 * 우리 매장끼리 견줘서 위 3분의 1 = 경쟁 셈, 아래 3분의 1 = 덜함, 나머지 = 보통. 직접 경쟁점이 없으면 덜함.
 * (데모 데이터처럼 모든 매장에 직접 경쟁점이 3곳 넘게 있어도 어느 매장이 더 센지 갈린다)
 */
function model(op: Store[], scans: Record<string, Scan>) {
  const base = op.map((s) => {
    const sc = scans[s.id] ?? null;
    const P = [...(sc?.places ?? [])].sort((a, b) => a.distance - b.distance);
    const D = P.filter((p) => p.direct);
    const R = sc?.radius ?? 800;
    const score = D.reduce((a, p) => a + Math.max(0, 1 - p.distance / R), 0);
    return { s, sc, P, D, near: D[0] ?? null, score };
  });
  const ranked = base.filter((r) => r.sc && r.D.length).sort((a, b) => b.score - a.score);
  const third = Math.ceil(ranked.length / 3);
  const rows = base.map((r) => {
    const i = ranked.indexOf(r);
    const lv: Lv = !r.sc ? 'none' : i < 0 ? 'ok' : i < third ? 'risk' : i >= ranked.length - third ? 'ok' : 'warn';
    return { ...r, lv };
  });
  const order: Record<Lv, number> = { risk: 0, warn: 1, ok: 2, none: 3 };
  rows.sort((a, b) => order[a.lv] - order[b.lv] || b.score - a.score);
  const done = rows.filter((r) => r.sc);
  const cnt = { risk: 0, warn: 0, ok: 0, none: 0 } as Record<Lv, number>;
  rows.forEach((r) => cnt[r.lv]++);
  // 경쟁 브랜드별: 우리 매장 몇 곳 주변에 있나, 가장 가까운 거리
  const br = new Map<string, { stores: Set<string>; near: number; n: number }>();
  for (const r of done)
    for (const p of r.P) {
      const b = brandOf(p.name);
      if (!b) continue;
      const x = br.get(b) ?? { stores: new Set<string>(), near: 9e9, n: 0 };
      x.stores.add(r.s.id);
      x.near = Math.min(x.near, p.distance);
      x.n++;
      br.set(b, x);
    }
  const brands = [...br].map(([name, x]) => ({ name, stores: x.stores.size, ids: x.stores, near: x.near, n: x.n })).sort((a, b) => b.stores - a.stores || a.near - b.near);
  const closest = done.filter((r) => r.near).sort((a, b) => a.near!.distance - b.near!.distance)[0];
  const last = done.map((r) => r.sc!.at).sort().pop() ?? null;
  return {
    rows,
    done,
    cnt,
    brands,
    closest,
    last,
    direct: done.reduce((a, r) => a + r.D.length, 0),
    similar: done.reduce((a, r) => a + r.P.length - r.D.length, 0),
  };
}
type M = ReturnType<typeof model>;
type Row = M['rows'][number];

function Lvl({ lv }: { lv: Lv }) {
  return <span className={`tb-lv ${lv === 'none' ? '' : `is-${lv}`}`}>{LV[lv]}</span>;
}

/* ---------- 윗부분 왼쪽 ---------- */
function NearK({ m, radius }: { m: M; radius: number }) {
  const most = m.done.filter((r) => r.D.length).sort((a, b) => b.D.length - a.D.length)[0];
  const parts: [Lv, number][] = (['risk', 'warn', 'ok', 'none'] as Lv[]).map((k) => [k, m.cnt[k]]);
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">반경 {distS(radius)} 안 직접 경쟁점</p>
      <p className="tb-hero-v">
        {m.direct}
        <span className="tb-u">곳</span>
      </p>
      <p className="tb-hero-d">
        <span>
          매장 {m.done.length}곳 주변 · 비슷한 메뉴 {m.similar}곳 더
        </span>
      </p>
      <div className="tb-lvbar" role="img" aria-label={parts.map(([k, v]) => `${LV[k]} ${v}곳`).join(', ')}>
        {parts.map(([k, v]) => (v ? <i key={k} className={`is-${k}`} style={{ flexGrow: v }} /> : null))}
      </div>
      <p className="tb-lvbar-l">
        {parts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <span key={k}>
              <i className={`is-${k}`} />
              {LV[k]} {v}
            </span>
          ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>직접 경쟁이 가장 많은 매장</dt>
          <dd>{most ? <><span>{storeShort(most.s.name)}</span>{most.D.length}곳</> : '없어요'}</dd>
        </div>
        <div>
          <dt>가장 가까운 직접 경쟁점</dt>
          <dd>{m.closest?.near ? <><span>{storeShort(m.closest.s.name)}</span>{distS(m.closest.near.distance)}</> : '없어요'}</dd>
        </div>
        <div>
          <dt>자주 마주치는 브랜드</dt>
          <dd>{m.brands[0] ? <><span>{m.brands[0].name}</span>{m.brands[0].stores}곳 주변</> : '없어요'}</dd>
        </div>
        <div>
          <dt>아직 찾지 않은 매장</dt>
          <dd>{m.cnt.none ? `${m.cnt.none}곳` : '없어요'}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 거리 띠 ---------- */
function Bands({ m, radius, onPick }: { m: M; radius: number; onPick: (id: string) => void }) {
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(radius * f));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장에서 얼마나 가까운가</h2>
        <p>경쟁이 센 매장부터 · 누르면 아래에서 가게를 봐요</p>
      </header>
      <div className="tb-comp-band" role="list">
        <div className="tb-comp-band-h" aria-hidden="true">
          <span />
          <span className="t">
            {ticks.map((t, i) => (
              <em key={t} style={{ left: `${i * 25}%` }}>
                {i === 0 ? '우리 매장' : distS(t)}
              </em>
            ))}
          </span>
          <span />
        </div>
        {m.rows.map((r) => (
          <button key={r.s.id} type="button" role="listitem" className="tb-comp-band-r" onClick={() => onPick(r.s.id)}>
            <span className="n">{storeShort(r.s.name)}</span>
            <span className="t">
              {[0.25, 0.5, 0.75].map((f) => (
                <i key={f} className="g" style={{ left: `${f * 100}%` }} />
              ))}
              {r.sc ? (
                r.P.map((p) => (
                  <i
                    key={p.id}
                    className={`d ${p.direct ? 'is-direct' : ''}`}
                    style={{ left: `${Math.min(1, p.distance / radius) * 100}%` }}
                    title={`${p.name} · ${distS(p.distance)}`}
                  />
                ))
              ) : (
                <em>아직 찾지 않았어요</em>
              )}
            </span>
            <span className="c">{r.sc ? <><b>{r.D.length}</b> / {r.P.length}</> : '—'}</span>
          </button>
        ))}
      </div>
      <p className="tb-legend tb-comp-band-k">
        <span>
          <i className="tb-comp-dot is-direct" />
          직접 경쟁(쭈꾸미)
        </span>
        <span>
          <i className="tb-comp-dot" />
          비슷한 메뉴(낙지 · 오징어 · 문어)
        </span>
        <span>오른쪽 숫자 = 직접 / 전체</span>
      </p>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 매장별 막대 ---------- */
function Bars({ m, onPick }: { m: M; onPick: (id: string) => void }) {
  const max = Math.max(1, ...m.rows.map((r) => r.P.length));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장별 경쟁점 수</h2>
        <p>진한 칸 = 직접 경쟁 · 옅은 칸 = 비슷한 메뉴</p>
      </header>
      <div className="tb-comp-sbar" role="list">
        {m.rows.map((r) => (
          <button key={r.s.id} type="button" role="listitem" className="tb-comp-sbar-r" onClick={() => onPick(r.s.id)}>
            <span className="n">{storeShort(r.s.name)}</span>
            <span className="b">
              {r.sc ? (
                <>
                  <i className="a" style={{ width: `${(r.D.length / max) * 100}%` }} />
                  <i className="s" style={{ width: `${((r.P.length - r.D.length) / max) * 100}%` }} />
                </>
              ) : (
                <em>아직 찾지 않았어요</em>
              )}
            </span>
            <span className="c">{r.sc ? `직접 ${r.D.length} · 비슷 ${r.P.length - r.D.length}` : '—'}</span>
            <span className="l">
              <Lvl lv={r.lv} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 경쟁 브랜드별 ---------- */
function Brands({ m, stores }: { m: M; stores: Store[] }) {
  const max = Math.max(1, m.done.length);
  const name = new Map(stores.map((s) => [s.id, storeShort(s.name)]));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>자주 마주치는 경쟁 브랜드</h2>
        <p>찾은 매장 {m.done.length}곳 중 몇 곳 주변에 있나</p>
      </header>
      {m.brands.length ? (
        <ul className="tb-comp-brs">
          {m.brands.map((b) => (
            <li key={b.name}>
              <p className="n">
                {b.name}
                <span>가장 가까운 곳 {distS(b.near)}</span>
              </p>
              <p className="b">
                <i style={{ width: `${(b.stores / max) * 100}%` }} />
              </p>
              <p className="c">{b.stores}곳</p>
              <p className="s">
                {[...b.ids]
                  .slice(0, 6)
                  .map((id) => name.get(id))
                  .join(' · ')}
                {b.ids.size > 6 ? ` 외 ${b.ids.size - 6}곳` : ''}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">찾은 가게 중 경쟁 브랜드 표에 있는 브랜드가 없어요</p>
      )}
    </div>
  );
}

/* ---------- 매장별 주변 가게 ---------- */
function Places({
  m,
  sel,
  setSel,
  busy,
  all,
  onScan,
  boxRef,
}: {
  m: M;
  sel: string;
  setSel: (id: string) => void;
  busy: Record<string, boolean>;
  all: { i: number; n: number } | null;
  onScan: (s: Store) => void;
  boxRef: RefObject<HTMLElement | null>;
}) {
  const r = m.rows.find((x) => x.s.id === sel) ?? m.rows[0];
  const [more, setMore] = useState(false);
  useEffect(() => setMore(false), [sel]);
  const shown = more ? r.P : r.P.slice(0, SHOW);
  const radius = r.sc?.radius ?? 800;
  return (
    <section ref={boxRef} className="tb-panel tb-comp-pl">
      <header className="tb-sec-h">
        <h2>매장별 주변 가게</h2>
        <p>이름을 누르면 네이버 플레이스가 새 창으로 열려요</p>
      </header>
      <div className="tb-comp-pl-g">
        <ul className="tb-comp-pl-s" aria-label="매장 고르기">
          {m.rows.map((x) => (
            <li key={x.s.id}>
              <button type="button" aria-pressed={x.s.id === r.s.id} onClick={() => setSel(x.s.id)}>
                <span className="n">{storeShort(x.s.name)}</span>
                <span className="c">{x.sc ? `직접 ${x.D.length} · 비슷 ${x.P.length - x.D.length}` : busy[x.s.id] ? '찾는 중…' : '아직 안 찾음'}</span>
                <span className={`p is-${x.lv}`} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <div className="tb-comp-pl-d">
          <div className="tb-comp-pl-dh">
            <div>
              <h3>{storeShort(r.s.name)}</h3>
              <p>
                <Lvl lv={r.lv} />
                {r.sc ? <span>{dtShort(r.sc.at)} 기준 · 반경 {distS(radius)}</span> : <span>반경 {distS(radius)} 안을 찾아요 · 매장당 1~3분</span>}
              </p>
            </div>
            <button type="button" className="tb-btn" disabled={!!busy[r.s.id] || !!all} onClick={() => onScan(r.s)}>
              <Icon name="refresh" size={16} />
              {busy[r.s.id] ? '찾는 중…' : r.sc ? '다시 찾기' : '찾기'}
            </button>
          </div>
          {!r.sc ? (
            <p className="tb-empty">아직 찾지 않았어요. 찾기를 누르면 오픈업에서 주변 가게를 찾아요.</p>
          ) : !r.P.length ? (
            <p className="tb-empty">반경 안에 쭈꾸미 · 낙지 · 오징어 음식점이 없어요</p>
          ) : (
            <>
              <ul className="tb-comp-pl-l">
                {shown.map((p) => (
                  <Place key={p.id} p={p} radius={radius} />
                ))}
              </ul>
              {r.P.length > SHOW ? (
                <button type="button" className={`tb-comp-pl-more ${more ? 'is-open' : ''}`} aria-expanded={more} onClick={() => setMore((x) => !x)}>
                  {more ? '접기' : `${r.P.length - SHOW}곳 더 보기`}
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
function Place({ p, radius }: { p: NearPlace; radius: number }) {
  const br = brandOf(p.name);
  return (
    <li className={p.direct ? 'is-direct' : ''}>
      <span className="ds">
        <b>{distS(p.distance)}</b>
        <i>
          <u style={{ width: `${Math.min(1, p.distance / radius) * 100}%` }} />
        </i>
      </span>
      <span className="nm">
        <a href={p.url} target="_blank" rel="noreferrer">
          {p.name}
        </a>
        {p.direct ? <span className="tb-lv is-risk">직접</span> : null}
        {br ? <TbTag>{br}</TbTag> : null}
        <em>{p.category}</em>
      </span>
      <span className="bd">
        {p.building || p.address}
        {p.buildingStores != null ? (
          <em>
            {p.buildingSales ? `건물 월 ${manS(p.buildingSales)}` : '건물 매출 정보 없음'} · 매장 {p.buildingStores}개
          </em>
        ) : null}
      </span>
    </li>
  );
}

export function NearN({ stores, storesErr, onRetryStores }: { stores: Store[] | null; storesErr: string | null; onRetryStores: () => void }) {
  const v = useOption('comp_near');
  const [scans, setScans] = useState<Record<string, Scan>>({});
  const [radius, setRadius] = useState(800);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState<{ i: number; n: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState('');
  const box = useRef<HTMLElement | null>(null);

  const load = useCallback(() => {
    setErr(null);
    setReady(false);
    api<{ radius: number; scans: Scan[] }>('comp/near')
      .then((r) => {
        setRadius(r.radius);
        setScans(Object.fromEntries(r.scans.map((x) => [x.storeId, x])));
      })
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message);
      })
      .finally(() => setReady(true));
  }, []);
  useEffect(load, [load]);

  const op = useMemo(() => opStores(stores ?? []), [stores]);
  const m = useMemo(() => model(op, scans), [op, scans]);

  // 맥미니에 맡기고 끝날 때까지 몇 초마다 묻는다 (건물 수에 따라 1~3분). 옛 화면과 같은 처리
  const scan = async (s: Store, quiet = false) => {
    setBusy((b) => ({ ...b, [s.id]: true }));
    try {
      const { jobId } = await api<{ jobId: string }>(`comp/near/${s.id}`, { method: 'POST' });
      const until = Date.now() + 8 * 60_000;
      for (;;) {
        await sleep(4000);
        const st = await api<{ status: string; error: string | null; result: Scan | null }>(`comp/near/jobs/${jobId}`);
        if (st.status === 'DONE' && st.result) {
          const r = st.result;
          setScans((x) => ({ ...x, [s.id]: r }));
          if (!quiet) toast(`${storeShort(s.name)} 주변 ${r.places.length}곳을 찾았어요`);
          return true;
        }
        if (st.status === 'FAILED' || st.status === 'CANCELED') throw new Error(`${storeShort(s.name)}: ${st.error || '오픈업에서 찾지 못했어요'}`);
        if (Date.now() > until) throw new Error(`${storeShort(s.name)}: 8분 안에 끝나지 않았어요. 잠시 뒤 다시 찾아 주세요`);
      }
    } catch (e) {
      toast((e as Error).message, 4000);
      return false;
    } finally {
      setBusy((b) => ({ ...b, [s.id]: false }));
    }
  };
  const scanAll = async () => {
    if (all) return;
    // 한꺼번에 맡기고(맥미니는 차례로 처리) 끝나는 대로 센다
    let ok = 0,
      done = 0;
    setAll({ i: 0, n: op.length });
    await Promise.all(
      op.map(async (s) => {
        if (await scan(s, true)) ok++;
        setAll({ i: ++done, n: op.length });
      }),
    );
    setAll(null);
    toast(`${ok} / ${op.length}개 매장을 찾았어요`);
  };
  const pick = (id: string) => {
    setSel(id);
    requestAnimationFrame(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const acts = (
    <TopActs>
      <button type="button" className="tb-btn" disabled={!!all || !op.length || !ready} onClick={() => void scanAll()} title="모든 운영 매장 주변을 다시 찾아요 (매장당 1~3분)">
        <Icon name="refresh" size={16} />
        {all ? `찾는 중 · ${all.i} / ${all.n} 끝남` : '전체 매장 찾기'}
      </button>
    </TopActs>
  );

  if (storesErr) return <CompErr title="우리 매장 주변 경쟁점" msg={`매장 목록을 불러오지 못했어요. ${storesErr}`} onRetry={onRetryStores} />;
  if (!stores || !ready) return <CompSk label="주변 경쟁점을 불러오는 중" rows={7} />;
  if (err) return <CompErr title="우리 매장 주변 경쟁점" msg={`찾은 기록을 불러오지 못했어요. ${err}`} onRetry={load} />;
  if (!op.length)
    return (
      <TbPanel title="우리 매장 주변 경쟁점">
        <p className="tb-empty">운영 중인 매장이 없어요. 매장을 등록하면 주변 경쟁점을 찾을 수 있어요.</p>
      </TbPanel>
    );
  return (
    <div className="tb-stack tb-comp-near">
      {acts}
      <section className="tb-panel tb-hero tb-comp-hero">
        <NearK m={m} radius={radius} />
        {v === 'b' ? <Bars m={m} onPick={pick} /> : v === 'c' ? <Brands m={m} stores={op} /> : <Bands m={m} radius={radius} onPick={pick} />}
      </section>
      <Places m={m} sel={sel} setSel={setSel} busy={busy} all={all} onScan={(s) => void scan(s)} boxRef={box} />
      <p className="tb-foot">
        출처: 오픈업(openub.com) 건물별 매장 목록 · 추정 매출 (맥미니의 오픈업 계정으로, 로그인이 풀렸을 땐 로그인 없이 조회). 이름에 쭈꾸미 · 주꾸미 · 쭈삼 · 낙지 · 문어 · 오징어가 들어간 가게만, 우리 매장은 빼요.
        직접 경쟁 = 이름에 쭈꾸미 · 주꾸미 · 쭈삼이 들어간 곳. 경쟁 셈 · 보통 · 덜함은 우리 매장끼리 견준 것으로, 직접 경쟁점이 많고 가까울수록 세요(매장 바로 앞 1점 ~ 반경 끝 0점을 더해 위 3분의 1이 경쟁 셈). 매출은 가게 한 곳이 아니라 그 가게가 있는 건물 전체 추정치예요.
        {m.last ? ` 마지막으로 찾은 때 ${dtShort(m.last)}.` : ''}
      </p>
    </div>
  );
}
