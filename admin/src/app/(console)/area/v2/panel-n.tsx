'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Sk, SkWrap, type IconName } from '@the-besir/ui';
import { OpenubLogin, openubExpired } from '@/components/openub-login';
import { perim, polyArea, rLabel, type Area, type AreaStore, type LL } from '../area-geo';
import { obWon, type ObBuilding, type ObResult } from '../area-openub';
import {
  STAGES,
  STAGE_CLS,
  STAGE_KO,
  STAGE_NOTE,
  areaCenter,
  daysAgo,
  agoKo,
  fewNames,
  km2,
  md,
  mdhm,
  mFmt,
  nearestStore,
  overlapWith,
  pyeong,
  short,
  shapeScale,
  storesInside,
  wonParts,
  type GeoHit,
  type ObHist,
} from './lib-n';
import { IC, Ico, MenuN, MiniShape, PanelHead, StageBar } from './ui-n';

/* =====================================================================
 * 지도 탭 옆 패널의 화면들. 패널은 한 번에 하나만 보여 준다 (map-n.tsx 가 고른다)
 *   처음(상권 · 최근 조회) · 후보 고르기 · 찾은 자리 · 매출 조회 결과 · 고른 상권 · 그리는 중
 * ===================================================================== */

/** 패널 본문 + 아래 버튼 줄 */
export function Pane({ children, act }: { children: ReactNode; act?: ReactNode }) {
  return (
    <>
      <div className="tb-area-body">{children}</div>
      {act ? <div className="tb-area-act">{act}</div> : null}
    </>
  );
}

/* ---------- 맨 위 찾기 칸: 주변 매출(오픈업) | 위치 찾기(지도만 옮김) ---------- */
export function SearchBox({
  mode,
  setMode,
  q,
  setQ,
  onGo,
  busy,
  miss,
}: {
  mode: 'ob' | 'geo';
  setMode: (m: 'ob' | 'geo') => void;
  q: string;
  setQ: (v: string) => void;
  onGo: () => void;
  busy: boolean;
  miss: string;
}) {
  return (
    <div className="tb-area-q">
      <div className="tb-area-qh">
        <div className="tb-chips" role="group" aria-label="찾는 방법">
          <button type="button" className="tb-chip" aria-pressed={mode === 'ob'} onClick={() => setMode('ob')}>
            주변 매출
          </button>
          <button type="button" className="tb-chip" aria-pressed={mode === 'geo'} onClick={() => setMode('geo')}>
            위치 찾기
          </button>
        </div>
        {/* 오픈업 로그인은 운영사 계정에만 보인다 */}
        <OpenubLogin className="tb-btn tb-btn-text" />
      </div>
      <div className="tb-area-qf">
        <span className="tb-area-qi">
          <Ico d={IC.search} />
          <input
            className="tb-in tb-area-in"
            aria-label={mode === 'ob' ? '매출을 볼 매장 이름이나 주소' : '찾을 주소나 장소'}
            placeholder={mode === 'ob' ? '매장 이름이나 주소' : '주소나 장소'}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && onGo()}
          />
        </span>
        <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={onGo}>
          {mode === 'ob' ? '조회' : '찾기'}
        </button>
      </div>
      <p className={`tb-area-qn ${miss ? 'is-miss' : ''}`}>
        {miss || (mode === 'ob' ? '예: 판교역로 166 · 그 건물의 추정 월매출을 오픈업에서 가져와요' : '예: 동탄호수공원로 21 · 지도만 그 자리로 옮기고 핀을 꽂아요')}
      </p>
    </div>
  );
}

/* ---------- 처음: 저장한 상권(단계별) | 최근 조회 ---------- */
export function IdleView({
  areas,
  stores,
  ready,
  hist,
  noTerr,
  hoverId,
  onPick,
  onHover,
  onDrawFor,
  onDraw,
  onManage,
  onOpenHist,
}: {
  areas: Area[];
  stores: AreaStore[];
  ready: boolean;
  hist: ObHist[] | null;
  noTerr: AreaStore[];
  hoverId: string | null;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
  onDrawFor: (s: AreaStore) => void;
  onDraw: () => void;
  onManage: () => void;
  onOpenHist: (h: ObHist) => void;
}) {
  const [side, setSide] = useState<'areas' | 'hist'>('areas');
  return (
    <Pane>
      <div className="tb-area-ih">
        <div className="tb-chips" role="group" aria-label="패널에 보일 것">
          <button type="button" className="tb-chip" aria-pressed={side === 'areas'} onClick={() => setSide('areas')}>
            저장한 상권 {ready ? areas.length : ''}
          </button>
          <button type="button" className="tb-chip" aria-pressed={side === 'hist'} onClick={() => setSide('hist')}>
            최근 조회 {hist ? hist.length : ''}
          </button>
        </div>
        {side === 'areas' ? (
          <button type="button" className="tb-btn tb-btn-text" onClick={onManage}>
            관리
            <Ico d={IC.next} />
          </button>
        ) : null}
      </div>
      {side === 'areas' ? (
        <AreaGroups areas={areas} stores={stores} ready={ready} noTerr={noTerr} hoverId={hoverId} onPick={onPick} onHover={onHover} onDrawFor={onDrawFor} onDraw={onDraw} />
      ) : (
        <HistList list={hist} onOpen={onOpenHist} />
      )}
    </Pane>
  );
}

function AreaGroups({
  areas,
  stores,
  ready,
  noTerr,
  hoverId,
  onPick,
  onHover,
  onDrawFor,
  onDraw,
}: {
  areas: Area[];
  stores: AreaStore[];
  ready: boolean;
  noTerr: AreaStore[];
  hoverId: string | null;
  onPick: (id: string) => void;
  onHover: (id: string | null) => void;
  onDrawFor: (s: AreaStore) => void;
  onDraw: () => void;
}) {
  const scale = useMemo(() => shapeScale(areas), [areas]);
  if (!ready)
    return (
      <SkWrap label="저장한 상권을 불러오는 중">
        <div className="tb-area-sk">
          <Sk h={8} />
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="r">
              <Sk w={28} h={28} r={6} />
              <div>
                <Sk w={i % 2 ? '64%' : '80%'} h={12} />
                <Sk w="40%" h={10} />
              </div>
            </div>
          ))}
        </div>
      </SkWrap>
    );
  if (!areas.length)
    return (
      <div className="tb-area-empty">
        <p className="t">아직 저장한 상권이 없어요</p>
        <p className="d">지도에 상권 경계를 그려 저장하면 단계(관심 · 후보 · 확정 · 영업지역)별로 여기 모여요.</p>
        <button type="button" className="tb-btn tb-btn-pri" onClick={onDraw}>
          <Ico d={IC.pen} />첫 상권 그리기
        </button>
      </div>
    );
  const storeName = (id: string | null) => {
    const s = stores.find((x) => x.id === id);
    return s ? short(s) : '';
  };
  return (
    <>
      <StageBar areas={areas} />
      {STAGES.map((s) => {
        const L = areas.filter((a) => a.status === s);
        if (!L.length) return null;
        return (
          <section key={s} className="tb-area-grp">
            <h3>
              <i className={`tb-area-sw ${STAGE_CLS[s]}`} />
              {STAGE_KO[s]}
              <b>{L.length}</b>
              <span>{STAGE_NOTE[s]}</span>
            </h3>
            <ul>
              {L.map((a) => {
                const n = a.storeId ? null : nearestStore(areaCenter(a), stores);
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      className={`tb-area-row ${a.hidden ? 'is-off' : ''} ${hoverId === a.id ? 'is-hot' : ''}`}
                      onClick={() => onPick(a.id)}
                      onMouseEnter={() => onHover(a.id)}
                      onMouseLeave={() => onHover(null)}
                      onFocus={() => onHover(a.id)}
                      onBlur={() => onHover(null)}
                    >
                      <MiniShape a={a} scale={scale} size={32} />
                      <span className="n">{a.name}</span>
                      <span className="m">
                        {a.storeId ? `${storeName(a.storeId)} 영업지역` : n ? `${short(n.s)}에서 ${mFmt(n.d)}` : km2(polyArea(a.shape.pts))}
                        {a.hidden ? ' · 지도에서 숨김' : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {noTerr.length ? (
        <section className="tb-area-gap">
          <h3 className="tb-h3">
            영업지역을 아직 안 그린 매장 <b>{noTerr.length}곳</b>
          </h3>
          <p className="d">누르면 그 매장 둘레에 원을 그려 영업지역으로 저장할 수 있어요.</p>
          <div className="tb-area-chips">
            {noTerr.map((s) => (
              <button key={s.id} type="button" className="tb-area-chip" onClick={() => onDrawFor(s)}>
                {short(s)}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <p className="tb-foot">
        기본 지도(오픈스트리트맵)를 쓰고 있어요. <Link className="tb-link" href="/conn">연동</Link>에서 네이버 지도 Client ID를 넣으면 네이버 지도로 바뀌어요.
      </p>
    </>
  );
}

function HistList({ list, onOpen }: { list: ObHist[] | null; onOpen: (h: ObHist) => void }) {
  const [all, setAll] = useState(false);
  if (list === null)
    return (
      <SkWrap label="최근 조회를 불러오는 중">
        <div className="tb-area-sk">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="r">
              <div>
                <Sk w={i % 2 ? '60%' : '76%'} h={12} />
                <Sk w="88%" h={10} />
              </div>
            </div>
          ))}
        </div>
      </SkWrap>
    );
  if (!list.length)
    return (
      <div className="tb-area-empty">
        <p className="t">아직 조회한 곳이 없어요</p>
        <p className="d">위 칸에 매장 이름이나 주소를 넣고 조회하면 여기 남아요 (1년 보관).</p>
      </div>
    );
  const L = all ? list : list.slice(0, 6);
  const mx = Math.max(1, ...list.map((h) => h.monthSales ?? 0));
  return (
    <>
      <ul className="tb-area-hist">
        {L.map((h) => (
          <li key={h.id}>
            <button type="button" disabled={!h.ok} title={h.ok ? '그때 결과 다시 보기' : (h.error ?? '진행 중')} onClick={() => onOpen(h)}>
              <span className="n">{h.q}</span>
              <span className={`v ${h.ok && h.monthSales != null ? '' : 'is-off'}`}>
                {h.ok ? (h.monthSales == null ? '비공개' : `월 ${obWon(h.monthSales)}`) : h.status === 'FAILED' || h.status === 'CANCELED' || h.status === 'DONE' ? '결과 없음' : '조회 중'}
              </span>
              <span className="b">{h.ok && h.monthSales != null ? <i style={{ width: `${Math.max(2, (h.monthSales / mx) * 100)}%` }} /> : null}</span>
              <span className="m">
                {mdhm(h.at)}
                {h.by ? ` · ${h.by}` : ''}
                {h.place ? ` · ${h.place}` : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {list.length > 6 ? (
        <button type="button" className="tb-area-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? '접기' : `${list.length - 6}건 더 보기`}
        </button>
      ) : null}
      <p className="tb-foot">누르면 그때 결과를 다시 열어요. 오픈업에 다시 묻지 않아요. 기록은 1년 동안 남아요.</p>
    </>
  );
}

/* ---------- 찾은 곳이 여럿: 고르기 ---------- */
export function HitsView({ hits, onPick, onClose }: { hits: GeoHit[]; onPick: (h: GeoHit) => void; onClose: () => void }) {
  return (
    <Pane>
      <PanelHead k="위치 찾기" title={`${hits.length}곳이 나왔어요`} sub="하나를 고르면 지도가 그 자리로 옮겨 가요" onClose={onClose} />
      <ul className="tb-area-hits">
        {hits.map((h, i) => (
          <li key={i}>
            <button type="button" onClick={() => onPick(h)}>
              <Ico d={IC.pin} />
              <span>
                <b>{h.name || h.address}</b>
                {h.name ? <em>{h.address}</em> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Pane>
  );
}

/* ---------- 한 자리에 대한 판정: 가까운 매장 · 영업지역 안/밖 · 반경 안 매장 ---------- */
export interface PlaceCheck {
  near: { s: AreaStore; d: number } | null;
  inside: Area[];
  within: AreaStore[];
}
export function Verdict({ c, radius }: { c: PlaceCheck; radius: number }) {
  const own = c.near && c.near.d < 30 ? c.near.s : null;
  const terr = c.inside.filter((a) => a.status === 'TERRITORY');
  const other = c.inside.filter((a) => a.status !== 'TERRITORY');
  const terrOther = terr.filter((a) => a.storeId !== own?.id);
  return (
    <dl className="tb-kv tb-area-kv">
      <div>
        <dt>가장 가까운 매장</dt>
        <dd>
          {c.near ? (
            <>
              <span>{short(c.near.s)}</span>
              {own ? '바로 이 자리' : mFmt(c.near.d)}
            </>
          ) : (
            '—'
          )}
        </dd>
      </div>
      <div>
        <dt>영업지역</dt>
        <dd>
          {terrOther.length ? (
            <span className="tb-lv is-risk">{terrOther[0].name} 안</span>
          ) : terr.length ? (
            <span className="tb-lv">이 매장 영업지역</span>
          ) : (
            <span className="tb-lv is-ok">다른 매장 영업지역 밖</span>
          )}
        </dd>
      </div>
      {other.length ? (
        <div>
          <dt>저장한 상권</dt>
          <dd>
            <span className="tb-lv">
              {STAGE_KO[other[0].status]} · {other[0].name}
            </span>
          </dd>
        </div>
      ) : null}
      <div>
        <dt>반경 {rLabel(radius)} 안 매장</dt>
        <dd>{c.within.length ? c.within.map(short).join(' · ') : '없음'}</dd>
      </div>
    </dl>
  );
}

/* ---------- 위치만 찾은 자리 ---------- */
export function FoundView({ found, check, radius, onClose, onLookup, onDrawHere }: { found: GeoHit; check: PlaceCheck; radius: number; onClose: () => void; onLookup: () => void; onDrawHere: () => void }) {
  return (
    <Pane
      act={
        <>
          <button type="button" className="tb-btn" onClick={onDrawHere}>
            <Ico d={IC.circle} />이 자리에 상권 그리기
          </button>
          <span className="tb-grow" />
          <button type="button" className="tb-btn tb-btn-pri" onClick={onLookup}>
            주변 매출 조회
          </button>
        </>
      }
    >
      <PanelHead k="찾은 자리" title={found.name || found.address} sub={found.name ? found.address : undefined} onClose={onClose} closeLabel="핀 지우기" />
      <Verdict c={check} radius={radius} />
      <p className="tb-foot">이 자리에 매장 반경과 같은 점선 원을 그려 뒀어요. 반경은 지도 위 &lsquo;매장 반경&rsquo;에서 바꿔요.</p>
    </Pane>
  );
}

/* ---------- 매출 조회: 기다리는 중 · 실패 ---------- */
export function ObWait({ q, stage, onClose }: { q: string; stage: string; onClose: () => void }) {
  return (
    <Pane>
      <PanelHead k="주변 매출" title={q || '조회'} sub={stage} onClose={onClose} closeLabel="조회 그만" />
      <SkWrap label={stage}>
        <div className="tb-area-sk is-res">
          <Sk w="40%" h={12} />
          <Sk w="64%" h={44} r={8} />
          <Sk w="80%" h={12} />
          <Sk h={120} r={8} />
          <Sk h={12} />
          <Sk w="72%" h={12} />
        </div>
      </SkWrap>
    </Pane>
  );
}
export function ObErr({ q, err, operator, onClose, onRetry }: { q: string; err: string; operator: boolean; onClose: () => void; onRetry: () => void }) {
  const expired = openubExpired(err);
  return (
    <Pane
      act={
        <>
          <span className="tb-grow" />
          <button type="button" className="tb-btn" onClick={onRetry}>
            다시 조회
          </button>
        </>
      }
    >
      <PanelHead k="주변 매출" title={q || '조회'} onClose={onClose} />
      <div className="tb-area-err">
        <span className="tb-lv is-risk">조회하지 못했어요</span>
        <p>{expired && !operator ? '오픈업 연결이 잠시 끊겼어요. 운영사에서 다시 연결하면 조회할 수 있어요.' : err}</p>
        {expired ? <OpenubLogin label="오픈업 다시 로그인 (휴대폰 인증번호)" className="tb-btn tb-btn-pri" /> : null}
      </div>
    </Pane>
  );
}

/* ---------- 매출 조회 결과 ---------- */
const WK = ['월', '화', '수', '목', '금', '토', '일'];

export function ResultView({
  r,
  variant,
  check,
  radius,
  onClose,
  onAlt,
  onDrawHere,
}: {
  r: ObResult;
  variant: string;
  check: PlaceCheck;
  radius: number;
  onClose: () => void;
  onAlt: (a: string) => void;
  onDrawHere: () => void;
}) {
  const [shops, setShops] = useState(false);
  const [n, u] = wonParts(r.monthSales);
  const note =
    r.rough && !r.hit.length
      ? `위치를 동네 단위로만 찾았어요('${r.place}'). 결과가 정확하지 않을 수 있어요. '매장 이름 + 지점 이름'이나 도로명 주소로 다시 조회해 주세요.`
      : !r.isAddr && !r.hit.length
        ? `이 건물 매장 목록에서 '${r.q.split(/\s+/)[0]}'을(를) 못 찾았어요. 다른 지점이나 옆 건물일 수 있어요. 지점 이름이나 도로명 주소로 다시 조회하면 정확해요.`
        : '';
  const big = (
    <div className="tb-area-big">
      <p className="l">이 건물 추정 월매출</p>
      <p className={`v ${r.hidden ? 'is-off' : ''}`}>
        {r.hidden ? (
          '비공개'
        ) : (
          <>
            {n}
            <span className="tb-u">{u}</span>
          </>
        )}
      </p>
      <p className="d">
        {r.hidden ? '오픈업이 이 건물 매출을 보여 주지 않았어요' : `건물 안 매장 ${r.main.count}곳 합계`}
        {r.cats.length ? ` · ${r.cats.map(([k, v]) => `${k} ${v}`).join(' · ')}` : ''}
      </p>
    </div>
  );
  return (
    <Pane
      act={
        <>
          <button type="button" className="tb-btn" onClick={onDrawHere}>
            <Ico d={IC.circle} />이 자리에 상권 그리기
          </button>
        </>
      }
    >
      <PanelHead k={r.isPlace ? '찾은 곳' : '찾은 주소'} title={r.main.nm || r.main.addr} sub={r.main.nm ? r.main.addr : r.place} onClose={onClose} closeLabel="결과 닫기" />
      {variant === 'b' ? <NearCmp r={r} top /> : big}
      <Verdict c={check} radius={radius} />
      {note ? (
        <p className="tb-area-note">
          <span className="tb-lv is-warn">확인 필요</span>
          {note}
        </p>
      ) : null}
      {r.hit.length ? (
        <section className="tb-area-sec">
          <h3 className="tb-h3">이 건물에서 찾은 매장</h3>
          <div className="tb-area-chips">
            {r.hit.map((s, i) => (
              <span key={i} className="tb-area-chip is-static">
                {s.nm}
                <em>{s.sl}</em>
              </span>
            ))}
          </div>
          <p className="tb-foot">매장 한 곳만의 매출은 오픈업에서도 로그인(유료) 정보라 건물 합계로 보여 드려요.</p>
        </section>
      ) : null}
      {r.pattern ? (
        <section className="tb-area-sec">
          <h3 className="tb-h3">요일별 매출 비중 (%)</h3>
          <Week p={r.pattern} />
        </section>
      ) : r.anon ? (
        <section className="tb-area-sec">
          <h3 className="tb-h3">요일별 매출 비중 (%)</h3>
          <p className="tb-foot">로그인 없이 조회해서 오픈업이 이 건물의 요일별 매출 · 남녀 비율을 주지 않았어요.</p>
        </section>
      ) : null}
      {variant === 'b' ? (
        <section className="tb-area-sec">{big}</section>
      ) : r.near.length ? (
        <section className="tb-area-sec">
          <h3 className="tb-h3">바로 옆 건물 · 160m 안</h3>
          <NearCmp r={r} />
        </section>
      ) : null}
      {r.stores.length ? (
        <section className="tb-area-sec">
          <button type="button" className="tb-area-more" aria-expanded={shops} onClick={() => setShops((v) => !v)}>
            {shops ? '건물 매장 접기' : `이 건물 매장 ${r.stores.length}곳 보기`}
          </button>
          {shops ? (
            <ul className="tb-area-shops">
              {r.stores.map((s, i) => (
                <li key={i}>
                  <span>{s.nm}</span>
                  <em>
                    {s.sl} · {s.mi}
                  </em>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
      {r.alts.length ? (
        <section className="tb-area-sec">
          <h3 className="tb-h3">다른 후보로 다시 조회</h3>
          <div className="tb-area-chips">
            {r.alts.map((a) => (
              <button key={a} type="button" className="tb-area-chip" onClick={() => onAlt(a)}>
                {a}
              </button>
            ))}
          </div>
        </section>
      ) : null}
      <p className="tb-foot">
        출처: 오픈업(openub.com) 추정치 · <span className="tb-area-nw">{r.anon ? '로그인 없이' : '오픈업 계정으로'} {mdhm(r.at)} 조회</span>
      </p>
    </Pane>
  );
}

function Week({ p }: { p: NonNullable<ObResult['pattern']> }) {
  const mx = Math.max(...p.weekday, 0.0001);
  return (
    <>
      <div className="tb-area-wk" role="img" aria-label={p.weekday.map((v, i) => `${WK[i]} ${Math.round(v * 100)}%`).join(', ')}>
        {p.weekday.map((v, i) => (
          <div key={i} className={i >= 5 ? 'is-we' : ''}>
            <b>{Math.round(v * 100)}</b>
            <span>
              <i style={{ height: `${Math.max(4, (v / mx) * 100)}%` }} />
            </span>
            <em>{WK[i]}</em>
          </div>
        ))}
      </div>
      <p className="tb-area-wks">
        <span>
          평일 <b>{p.weekdayPct}%</b>
        </span>
        <span>
          주말 <b>{p.weekendPct}%</b>
        </span>
        <span>
          여성 <b>{p.femalePct}%</b>
        </span>
        <span>
          남성 <b>{p.malePct}%</b>
        </span>
      </p>
    </>
  );
}

/** 이 건물과 160m 안 건물의 월매출 막대. top: 결과 맨 위(시안 B)에서는 매출 순 · 순위 한 줄 */
function NearCmp({ r, top }: { r: ObResult; top?: boolean }) {
  const me: ObBuilding = { ...r.main, sales: r.hidden ? null : r.monthSales };
  const rows = top ? [me, ...r.near].sort((a, b) => (b.sales ?? -1) - (a.sales ?? -1)) : [me, ...r.near];
  const mx = Math.max(1, ...rows.map((b) => b.sales ?? 0));
  const known = rows.filter((b) => b.sales != null);
  const rank = me.sales == null ? 0 : known.findIndex((b) => b.k === me.k) + 1;
  const avg = r.near.filter((b) => b.sales != null);
  const avgV = avg.length ? avg.reduce((s, b) => s + (b.sales ?? 0), 0) / avg.length : null;
  return (
    <div className={`tb-area-nb ${top ? 'is-top' : ''}`}>
      {top ? (
        <div className="tb-area-nbh">
          <p className="l">이 건물과 160m 안 건물 월매출</p>
          <p className="v">
            {rank ? (
              <>
                {known.length}곳 중 <b>{rank}위</b>
              </>
            ) : (
              '이 건물은 비공개'
            )}
          </p>
          <p className="d">{avgV != null ? `옆 건물 평균 월 ${obWon(avgV)}` : '옆 건물 매출은 비공개'}</p>
        </div>
      ) : null}
      <ul>
        {rows.map((b) => (
          <li key={b.k} className={b.k === me.k ? 'is-me' : ''}>
            <span className="n">
              {b.k === me.k ? '이 건물' : b.nm || b.addr}
              <em>{b.k === me.k ? `매장 ${b.count}곳` : `${b.d}m · 매장 ${b.count}곳`}</em>
            </span>
            <span className="b">{b.sales != null ? <i style={{ width: `${Math.max(2, (b.sales / mx) * 100)}%` }} /> : null}</span>
            <span className={`v ${b.sales == null ? 'is-off' : ''}`}>{b.sales == null ? '비공개' : obWon(b.sales)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- 고른 상권 ---------- */
export function AreaDetail({
  a,
  areas,
  stores,
  onBack,
  onEdit,
  onHide,
  onCopy,
  onDelete,
  onManage,
}: {
  a: Area;
  areas: Area[];
  stores: AreaStore[];
  onBack: () => void;
  onEdit: () => void;
  onHide: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onManage: () => void;
}) {
  const m2 = polyArea(a.shape.pts);
  const owner = stores.find((s) => s.id === a.storeId);
  const n = nearestStore(areaCenter(a), stores);
  const over = useMemo(() => overlapWith(a.shape.pts, areas, a.id), [a, areas]);
  const inside = useMemo(() => storesInside(a.shape.pts, stores), [a, stores]);
  const scale = useMemo(() => shapeScale([a]), [a]);
  const old = daysAgo(a.updatedAt);
  return (
    <Pane
      act={
        <>
          <MenuN
            label="더 하기"
            up
            items={[
              { k: 'hide', t: a.hidden ? '지도에 다시 보이기' : '지도에서 숨기기', on: onHide },
              { k: 'copy', t: '복사해서 새 상권으로', on: onCopy },
              { k: 'list', t: '관리 탭에서 보기', on: onManage },
              { k: 'del', t: '지우기', on: onDelete, dan: true },
            ]}
          />
          <span className="tb-grow" />
          <button type="button" className="tb-btn tb-btn-pri" onClick={onEdit}>
            <Ico d={IC.pen} />
            고치기
          </button>
        </>
      }
    >
      <PanelHead
        onBack={onBack}
        k={
          <>
            <i className={`tb-area-sw ${STAGE_CLS[a.status]}`} />
            {STAGE_KO[a.status]}
            {owner ? ` · ${short(owner)} 영업지역` : ''}
            {a.hidden ? ' · 지도에서 숨김' : ''}
          </>
        }
        title={a.name}
        sub={a.address ?? undefined}
      />
      <div className="tb-area-dsz">
        <MiniShape a={a} scale={scale} size={72} />
        <div>
          <p className="v">{km2(m2)}</p>
          <p className="d">
            {pyeong(m2)} · 둘레 {mFmt(perim(a.shape.pts))}
          </p>
        </div>
      </div>
      <dl className="tb-kv tb-area-kv">
        <div>
          <dt>{owner ? '연결 매장' : '가장 가까운 매장'}</dt>
          <dd>{owner ? short(owner) : n ? <><span>{short(n.s)}</span>{mFmt(n.d)}</> : '—'}</dd>
        </div>
        <div>
          <dt>안에 있는 매장</dt>
          <dd title={inside.length > 3 ? inside.map(short).join(' · ') : undefined}>{inside.length ? fewNames(inside.map(short)) : '없음'}</dd>
        </div>
        <div>
          <dt>겹치는 상권</dt>
          <dd>
            {over.length ? (
              <span className={`tb-lv ${over.some((x) => x.status === 'TERRITORY') || a.status === 'TERRITORY' ? 'is-risk' : 'is-warn'}`} title={over.map((x) => x.name).join(', ')}>{fewNames(over.map((x) => x.name), 2, ', ')}</span>
            ) : (
              <span className="tb-lv is-ok">없어요</span>
            )}
          </dd>
        </div>
        <div>
          <dt>마지막으로 고친 날</dt>
          <dd>
            <span>{agoKo(old)}</span>
            {md(a.updatedAt)}
          </dd>
        </div>
      </dl>
      {a.tags.length ? (
        <div className="tb-area-chips tb-area-tags">
          {a.tags.map((t) => (
            <span key={t} className="tb-area-chip is-static">
              #{t}
            </span>
          ))}
        </div>
      ) : null}
      {a.memo ? <p className="tb-area-memo">{a.memo}</p> : null}
    </Pane>
  );
}

/* ---------- 그리는 중 ---------- */
export type Tool = 'poly' | 'free' | 'circle' | 'rect';
export const TOOLS: [Tool, string, string, IconName][] = [
  ['poly', '다각형', '꼭짓점을 찍어서', IC.poly],
  ['free', '자유', '누른 채 끌어서', IC.free],
  ['circle', '원', '중심과 반경', IC.circle],
  ['rect', '사각형', '두 모서리', IC.rect],
];
const CR_CHIPS = [100, 300, 500, 1000, 2000, 3000];

export function DrawView({
  tool,
  setTool,
  P,
  nPts,
  cr,
  setCr,
  freePan,
  setFreePan,
  ready,
  areas,
  stores,
  ownerName,
  onUndo,
  onReset,
  onStop,
  onDone,
}: {
  tool: Tool;
  setTool: (t: Tool) => void;
  P: LL[];
  nPts: number;
  cr: number;
  setCr: (r: number) => void;
  freePan: boolean;
  setFreePan: (v: boolean) => void;
  ready: boolean;
  areas: Area[];
  stores: AreaStore[];
  ownerName: string;
  onUndo: () => void;
  onReset: () => void;
  onStop: () => void;
  onDone: () => void;
}) {
  const over = useMemo(() => overlapWith(P, areas), [P, areas]);
  const inside = useMemo(() => storesInside(P, stores), [P, stores]);
  const m2 = polyArea(P);
  return (
    <Pane
      act={
        <>
          {tool === 'poly' ? (
            <button type="button" className="tb-btn" disabled={!nPts} onClick={onUndo}>
              한 점 취소
            </button>
          ) : null}
          <button type="button" className="tb-btn" disabled={!P.length} onClick={onReset}>
            다시
          </button>
          <span className="tb-grow" />
          <button type="button" className="tb-btn tb-btn-pri" disabled={!ready} onClick={onDone}>
            완료 · 저장
          </button>
        </>
      }
    >
      <PanelHead k={ownerName ? `${ownerName} 영업지역 그리기` : '상권 그리기'} title="경계를 그려 주세요" sub="저장하기 전까지는 지도에만 있어요" onClose={onStop} closeLabel="그리기 그만" />
      <div className="tb-area-tools" role="group" aria-label="그리는 방법">
        {TOOLS.map(([k, nm, d, ic]) => (
          <button key={k} type="button" aria-pressed={tool === k} onClick={() => setTool(k)}>
            <Ico d={ic} size={20} />
            <b>{nm}</b>
            <span>{d}</span>
          </button>
        ))}
      </div>
      {tool === 'circle' ? (
        <div className="tb-area-f">
          <span>
            반경 <b>{cr >= 1000 ? `${(cr / 1000).toFixed(cr % 1000 ? 2 : 0)}km` : `${cr}m`}</b>
          </span>
          <div className="tb-chips tb-area-crs" role="group" aria-label="반경">
            {CR_CHIPS.map((r) => (
              <button key={r} type="button" className="tb-chip" aria-pressed={cr === r} onClick={() => setCr(r)}>
                {rLabel(r)}
              </button>
            ))}
          </div>
          <input className="tb-area-range" type="range" min={50} max={5000} step={50} value={cr} aria-label="반경 직접 맞추기" onChange={(e) => setCr(Number(e.target.value))} />
        </div>
      ) : null}
      {tool === 'free' ? (
        <div className="tb-chips tb-area-freepan" role="group" aria-label="자유 그리기 중 지도 조작">
          <button type="button" className="tb-chip" aria-pressed={!freePan} onClick={() => setFreePan(false)}>
            <Ico d={IC.pen} />
            그리기
          </button>
          <button type="button" className="tb-chip" aria-pressed={freePan} onClick={() => setFreePan(true)}>
            <Ico d={IC.hand} />
            지도 옮기기
          </button>
        </div>
      ) : null}
      {P.length >= 3 ? (
        <>
          <div className="tb-area-big is-s">
            <p className="l">그린 넓이</p>
            <p className="v">{km2(m2)}</p>
            <p className="d">
              {pyeong(m2)} · 둘레 {mFmt(perim(P))}
            </p>
          </div>
          <dl className="tb-kv tb-area-kv">
            <div>
              <dt>안에 있는 매장</dt>
              <dd title={inside.length > 3 ? inside.map(short).join(' · ') : undefined}>{inside.length ? fewNames(inside.map(short)) : '없음'}</dd>
            </div>
            <div>
              <dt>겹치는 상권</dt>
              <dd>
                {over.length ? (
                  <span className={`tb-lv ${over.some((x) => x.status === 'TERRITORY') ? 'is-risk' : 'is-warn'}`} title={over.map((x) => x.name).join(', ')}>{fewNames(over.map((x) => x.name), 2, ', ')}</span>
                ) : (
                  <span className="tb-lv is-ok">없어요</span>
                )}
              </dd>
            </div>
          </dl>
          <p className="tb-foot">그리는 동안 저장한 상권과 겹치는지, 안에 우리 매장이 있는지 바로 확인해요.</p>
        </>
      ) : null}
    </Pane>
  );
}
