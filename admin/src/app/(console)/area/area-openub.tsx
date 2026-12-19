'use client';

import { fmt } from './area-geo';

/** 서버 geo/openub 결과 (server/src/geo/openub-rules.ts ObResult). 금액은 만 원 */
export interface ObBuilding {
  k: string;
  addr: string;
  nm: string;
  d: number;
  sales: number | null;
  count: number;
}
export interface ObResult {
  q: string;
  place: string;
  isPlace: boolean;
  isAddr: boolean;
  rough: boolean;
  alts: string[];
  lat: number;
  lng: number;
  main: ObBuilding;
  monthSales: number | null;
  hidden: boolean;
  stores: { nm: string; sl: string; mi: string }[];
  cats: [string, number][];
  hit: { nm: string; sl: string }[];
  pattern: { weekday: number[]; weekdayPct: number; weekendPct: number; femalePct: number; malePct: number } | null;
  near: ObBuilding[];
  at: string;
  /** 맥미니 오픈업 계정이 아니라 서버가 로그인 없이 찾은 결과 (오픈업이 주지 않은 칸은 빈칸) */
  anon?: boolean;
}

/** 만 원 → '1.2억 원' / '3,400만 원' (기존 obWon) */
export const obWon = (v: number | null) =>
  v == null ? '비공개' : v >= 10000 ? `${Math.round(v / 1000) / 10}억 원` : `${fmt(Math.round(v))}만 원`;

const WK = ['월', '화', '수', '목', '금', '토', '일'];
const at = (s: string) => {
  const d = new Date(s);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 오픈업 매출 조회 결과 (기존 obCard 결과 부분) */
export function OpenubResult({ r, onAlt }: { r: ObResult; onAlt: (addr: string) => void }) {
  const mx = r.pattern ? Math.max(...r.pattern.weekday, 1) : 1;
  return (
    <div className="ob-res">
      <div className="xs mut">
        {r.isPlace ? '찾은 곳' : '찾은 주소'} · {r.place}
      </div>
      <div className="b" style={{ marginTop: 8 }}>
        {r.main.addr} {r.main.nm && <span className="mut">{r.main.nm}</span>}
      </div>
      <div className="ob-big">{r.hidden ? '비공개' : `월 ${obWon(r.monthSales)}`}</div>
      <div className="xs mut">
        {r.hidden ? '오픈업이 이 건물 매출을 보여 주지 않았어요' : `이 건물 전체 매장 합계 추정 월매출 · 매장 ${r.main.count}개`}
        {r.cats.length > 0 && ` · ${r.cats.map(([k, v]) => `${k} ${v}`).join(' · ')}`}
      </div>
      {r.rough && !r.hit.length ? (
        <div className="note" style={{ marginTop: 10 }}>
          ⚠️ 위치를 동네 단위로만 찾았어요(&apos;{r.place}&apos;). 결과가 정확하지 않을 수 있으니 &quot;매장명 + 지점명&quot;이나 도로명 주소로 다시
          조회해 주세요.
        </div>
      ) : !r.isAddr && !r.hit.length ? (
        <div className="note" style={{ marginTop: 10 }}>
          ⚠️ 이 건물 매장 목록에서 &apos;{r.q.split(/\s+/)[0]}&apos;을(를) 못 찾았어요. 다른 지점이나 옆 건물일 수 있어요. 지점명이나 도로명 주소로 다시
          조회하면 정확해요.
        </div>
      ) : null}
      {r.alts.length > 0 && (
        <div className="xs mut" style={{ marginTop: 8 }}>
          다른 후보:{' '}
          {r.alts.map((a, i) => (
            <span key={a}>
              {i > 0 && ' · '}
              <a
                href="#"
                className="blu"
                onClick={(e) => {
                  e.preventDefault();
                  onAlt(a);
                }}
              >
                {a}
              </a>
            </span>
          ))}
        </div>
      )}
      {r.hit.length > 0 && (
        <div className="sm" style={{ marginTop: 10 }}>
          찾은 매장:{' '}
          {r.hit.map((s, i) => (
            <span key={i} className="tag blu" style={{ marginRight: 4 }}>
              {s.nm} · {s.sl}
            </span>
          ))}
          <div className="xs mut" style={{ marginTop: 4 }}>
            매장 한 곳만의 매출은 오픈업에서도 로그인(유료) 정보라 건물 합계로 보여드려요
          </div>
        </div>
      )}
      {!r.pattern && r.anon && (
        <>
          <div className="sm b" style={{ marginTop: 12 }}>
            요일별 매출 비중
          </div>
          <div className="xs mut" style={{ marginTop: 4 }}>
            — (로그인 없이 조회해서 오픈업이 이 건물의 요일별 매출 · 남녀 비율을 주지 않았어요)
          </div>
        </>
      )}
      {r.pattern && (
        <>
          <div className="sm b" style={{ marginTop: 12 }}>
            요일별 매출 비중
          </div>
          <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 54, margin: '6px 0' }}>
            {r.pattern.weekday.map((v, i) => (
              <div key={i} style={{ flex: 1, textAlign: 'center' }}>
                <div
                  style={{
                    height: Math.max(3, Math.round((v / mx) * 38)),
                    background: i >= 5 ? '#f4a08f' : '#e5432f',
                    borderRadius: '4px 4px 1px 1px',
                  }}
                />
                <div className="xs mut">{WK[i]}</div>
              </div>
            ))}
          </div>
          <div className="xs mut">
            평일 {r.pattern.weekdayPct}% · 주말 {r.pattern.weekendPct}% · 여성 {r.pattern.femalePct}% / 남성 {r.pattern.malePct}%
          </div>
        </>
      )}
      {r.stores.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary className="sm">이 건물 매장 {r.stores.length}개 보기</summary>
          <div className="xs" style={{ marginTop: 6, lineHeight: 1.7 }}>
            {r.stores.map((s, i) => (
              <span key={i}>
                {i > 0 && ' · '}
                {s.nm} <span className="mut">{s.sl}</span>
              </span>
            ))}
          </div>
        </details>
      )}
      {r.near.length > 0 && (
        <>
          <div className="sm b" style={{ marginTop: 12 }}>
            바로 옆 건물 (160m 안)
          </div>
          {r.near.map((b) => (
            <div key={b.k} className="row" style={{ padding: '5px 0', borderBottom: '1px solid var(--line)' }}>
              <span className="grow xs">
                {b.nm || b.addr} <span className="mut">{b.d}m</span>
              </span>
              <b className="sm">월 {obWon(b.sales)}</b>
              <span className="xs mut" style={{ width: 44, textAlign: 'right' }}>
                {b.count}개
              </span>
            </div>
          ))}
        </>
      )}
      <div className="xs mut" style={{ marginTop: 10 }}>
        출처: 오픈업(openub.com) 추정치 · {r.anon ? '로그인 없이' : '맥미니의 오픈업 계정으로'} {at(r.at)} 조회
      </div>
    </div>
  );
}
