'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { Delta, IG_HQ, KpiBox, MktSkel, SNS_MODES, Stacking, StoreSeg, SyncBar, TrendCard, addDays, fmt, igHandle, nUrl, openStores, today, type Store } from './common';

/* 인스타 · 스레드 · 카카오톡 분석 (기존 mktInsta2 · mktThreads · mktKakao2).
 * 인스타 · 스레드 숫자는 서버 루틴 sns.collect 가 공식 API 로 모은다(api/v1/mkt/sns/:platform). 카카오톡 친구 수는 맥미니 수집기(mkt/metrics kakaoFriends). */

export type Mode = 'day' | 'week' | 'year';
export interface Ent {
  sid: string;
  name: string;
  url: string;
  shares: string[];
}
export const short = (n: string) => n.replace(/ \(.*\)/, '');
const dash = <span className="mut">—</span>;

/** 기존 igEntities(): 본사 공식 + 매장 인스타 (같은 계정을 쓰는 매장은 묶음) */
export function igEntities(open: Store[]): Ent[] {
  const L: Ent[] = [{ sid: 'hq', name: '본사 공식 (ggagdugi.official)', url: IG_HQ, shares: [] }];
  open.forEach((s) => {
    const u = s.links?.insta;
    if (!u) return;
    if (nUrl(u) === nUrl(IG_HQ)) return void L[0].shares.push(s.name);
    const ex = L.find((e) => nUrl(e.url) === nUrl(u));
    if (ex) ex.shares.push(s.name);
    else L.push({ sid: s.id, name: s.name, url: u, shares: [] });
  });
  return L;
}


export interface Snap {
  date: string;
  followers?: number;
  following?: number;
  posts?: number;
  likes?: number;
  comments?: number;
  views?: number;
  reposts?: number;
  shares?: number;
  recentN?: number;
}
export interface Recent {
  id: string;
  at: string;
  text: string;
  url: string | null;
  likes: number;
  comments: number;
  views?: number;
  reposts?: number;
  shares?: number;
}
export interface SAcc {
  id: string;
  handle: string;
  name: string;
  storeIds: string[];
  snaps: Snap[];
  recent: Recent[];
}
export interface SnsView {
  connected: boolean;
  status: { scope: string; status: string; message: string | null; checkedAt: string | null }[];
  accounts: SAcc[];
}
export type Num = Exclude<keyof Snap, 'date'>;

export function useSns(platform: 'instagram' | 'threads') {
  const [d, setD] = useState<SnsView | null>(null);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패해도 끝)
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api<SnsView>(`mkt/sns/${platform}`)
      .then(setD)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, [platform]);
  useEffect(load, [load]);
  const sync = async () => {
    setBusy(true);
    try {
      await api('mkt/sns/sync', { body: {} });
      toast('수집했어요');
      load();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { d, ready, busy, sync };
}

/** 그 날짜(포함) 이전 마지막 값 */
export const valAt = (a: SAcc | undefined, k: Num, date: string) => {
  if (!a) return null;
  const s = a.snaps.filter((x) => x.date <= date && x[k] != null).pop();
  return s ? (s[k] as number) : null;
};
export const sumAt = (L: (SAcc | undefined)[], k: Num, date: string) => {
  const v = L.map((a) => valAt(a, k, date)).filter((x): x is number => x != null);
  return v.length ? v.reduce((p, c) => p + c, 0) : null;
};
export const diff = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);

function SnsBar({ v, busy, onSync, onTab }: { v: SnsView | null; busy: boolean; onSync: () => void; onTab?: (t: string) => void }) {
  const st = v?.status ?? [];
  const bad = st.filter((x) => x.status === 'login_failed' || x.status === 'expired');
  const last = st.map((x) => x.checkedAt).filter(Boolean).sort().pop();
  return (
    <div className="card" style={{ marginBottom: 14, padding: '12px 16px' }}>
      <div className="row wrap" style={{ gap: 10 }}>
        {!v ? (
          <span className="tag">불러오는 중</span>
        ) : !v.connected ? (
          <span className="tag yel">토큰 없음</span>
        ) : bad.length ? (
          <span className="tag red">수집 실패 {bad.length}</span>
        ) : (
          <span className="tag grn">수집됨</span>
        )}
        <span className="sm mut grow">
          {v && !v.connected ? (
            <>
              공식 API 토큰을 넣으면 1시간마다 숫자와 댓글을 가져와요 ·{' '}
              {onTab && (
                <a href="#" className="blu" onClick={(e) => (e.preventDefault(), onTab('acct'))}>
                  계정 · 로그인에서 넣기
                </a>
              )}
            </>
          ) : (
            <>
              마지막 수집 {last ? new Date(last).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
              {bad.length ? ` · ${bad.map((x) => x.message).join(' · ')}` : ''}
            </>
          )}
        </span>
        <button className="btn sm" onClick={onSync} disabled={busy || !v?.connected}>
          {busy ? '수집 중…' : '지금 수집'}
        </button>
      </div>
    </div>
  );
}

function RecentTable({ L, showViews, names }: { L: (Recent & { acc: string })[]; showViews?: boolean; names?: boolean }) {
  return (
    <div className="tw">
      <table>
        <tbody>
          <tr>
            <th>날짜</th>
            {names && <th>계정</th>}
            <th>내용</th>
            {showViews && <th className="n">조회</th>}
            <th className="n">{showViews ? '좋아요' : '하트'}</th>
            <th className="n">댓글</th>
            {showViews && <th className="n">리포스트</th>}
            {showViews && <th className="n">공유</th>}
            <th></th>
          </tr>
          {L.length ? (
            L.map((m) => (
              <tr key={m.id}>
                <td className="xs">{m.at.slice(5, 10).replace('-', '/')}</td>
                {names && <td className="xs">{m.acc}</td>}
                <td className="sm" style={{ maxWidth: 380, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {m.text || <span className="mut">(글 없음)</span>}
                </td>
                {showViews && <td className="n">{fmt(m.views ?? 0)}</td>}
                <td className="n">{fmt(m.likes)}</td>
                <td className="n">{fmt(m.comments)}</td>
                {showViews && <td className="n">{fmt(m.reposts ?? 0)}</td>}
                {showViews && <td className="n">{fmt(m.shares ?? 0)}</td>}
                <td>
                  {m.url && (
                    <a className="xs blu" href={m.url} target="_blank" rel="noreferrer">
                      열기 ↗
                    </a>
                  )}
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={9} className="empty">
                게시물 데이터가 아직 없어요. 지금 수집을 눌러 주세요.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function InstaTab({ rows, onTab }: { rows: Store[] | null; onTab?: (t: string) => void }) {
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<Mode>('day');
  const { d, ready, busy, sync } = useSns('instagram');
  const open = openStores(rows);
  const E = igEntities(open);
  const accOf = (e: Ent) => d?.accounts.find((a) => a.handle === igHandle(e.url));
  const cur = sel ? E.filter((e) => e.sid === sel) : E;
  const A = cur.map(accOf);
  const td = today();
  const y1 = addDays(td, -1);
  const y7 = addDays(td, -7);
  const fol = sumAt(A, 'followers', td);
  const likes = sumAt(A, 'likes', td);
  const nRecent = sumAt(A, 'recentN', td);
  const recent = cur
    .flatMap((e) => (accOf(e)?.recent ?? []).map((m) => ({ ...m, acc: short(e.name) })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 20);
  if (!ready) return <MktSkel />;
  return (
    <>
      <SnsBar v={d} busy={busy} onSync={sync} onTab={onTab} />
      <div className="row wrap" style={{ marginBottom: 12 }}>
        <StoreSeg list={E.map((e) => [e.sid, short(e.name)])} cur={sel} onPick={setSel} />
      </div>
      <div className="grid g4">
        <KpiBox
          l="팔로워"
          v={fol == null ? '—' : fmt(fol)}
          s={
            <>
              오늘 <Delta v={diff(fol, sumAt(A, 'followers', y1))} /> · 7일 <Delta v={diff(fol, sumAt(A, 'followers', y7))} />
            </>
          }
        />
        <KpiBox l="팔로잉 · 게시물" v={`${fmt(sumAt(A, 'following', td)) || '—'} · ${fmt(sumAt(A, 'posts', td)) || '—'}`} s="팔로잉 · 게시물 수" />
        <KpiBox l={`하트 (최근 게시물 ${nRecent ?? 0}개)`} v={`${fmt(likes ?? 0)}개`} />
        <KpiBox l="댓글" v={fmt(sumAt(A, 'comments', td) ?? 0)} s="최근 게시물 합계 · 리포스트 · 공유는 인스타가 공개하지 않아요" />
      </div>
      <TrendCard
        title="팔로워 · 팔로잉 추이"
        mode={mode}
        modes={SNS_MODES}
        onMode={setMode}
        series={[
          { name: '팔로워', color: '#e5432f', at: (dt) => sumAt(A, 'followers', dt) },
          { name: '팔로잉', color: '#5aa9ff', at: (dt) => sumAt(A, 'following', dt) },
        ]}
        unit="명"
      />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          계정별 <span className="r mut sm">하트 · 댓글은 최근 게시물 12개 합계</span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>계정</th>
                <th className="n">팔로워</th>
                <th className="n">팔로잉</th>
                <th className="n">게시물</th>
                <th className="n">하트</th>
                <th className="n">댓글</th>
                <th className="n">평균 하트</th>
                <th className="n">7일 팔로워</th>
                <th></th>
              </tr>
              {E.map((e) => {
                const a = accOf(e);
                const f = valAt(a, 'followers', td);
                const lk = valAt(a, 'likes', td);
                const n = valAt(a, 'recentN', td);
                return (
                  <tr key={e.sid}>
                    <td>
                      <a href="#" className="blu" onClick={(ev) => (ev.preventDefault(), setSel(e.sid))}>
                        {e.name}
                      </a>
                      {e.shares.length > 0 && <div className="xs mut">같이 쓰는 매장: {e.shares.join(', ')}</div>}
                      {d?.connected && !a && <div className="xs yel">본사 페이스북 페이지에 연결 안 됨</div>}
                    </td>
                    <td className="n b">{f == null ? '—' : fmt(f)}</td>
                    <td className="n">{fmt(valAt(a, 'following', td)) || '—'}</td>
                    <td className="n">{fmt(valAt(a, 'posts', td)) || '—'}</td>
                    <td className="n">{lk == null ? '—' : fmt(lk)}</td>
                    <td className="n">{fmt(valAt(a, 'comments', td)) || '—'}</td>
                    <td className="n">{lk != null && n ? fmt(Math.round(lk / n)) : '—'}</td>
                    <td className="n">
                      <Delta v={diff(f, valAt(a, 'followers', y7))} />
                    </td>
                    <td>
                      <a className="xs blu" href={e.url} target="_blank" rel="noreferrer">
                        열기 ↗
                      </a>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          인스타가 없는 매장: {open.filter((s) => !s.links?.insta).map((s) => s.name).join(', ') || '없음'} · 매장 링크 탭에서 추가하고, 그 계정을 비즈니스 계정으로 바꿔 본사
          페이스북 페이지에 연결하면 다음 수집부터 들어와요.
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>최근 게시물 반응</h3>
        <RecentTable L={recent} names={!sel} />
        <div className="note" style={{ marginTop: 10 }}>
          숫자와 댓글은 인스타 공식 API 로 하루 세 번 가져와요. 새 댓글은 <b>AI 댓글 관리</b> 수신함에 들어가고, 영업시간 · 가격 · 예약처럼 사실을 묻는 댓글은 본사 확인으로
          표시돼요.
        </div>
      </div>
    </>
  );
}

export const thHandle = (u?: string | null) => ((String(u || '').match(/threads\.(?:net|com)\/@?([A-Za-z0-9._]+)/) || [])[1] || '').toLowerCase();

/** 스레드 분석: 본사 공식 계정 + 매장 스레드 (매장 링크의 threads 주소 · 토큰을 넣은 계정) */
export function ThreadsTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<Mode>('day');
  const { d, ready, busy, sync } = useSns('threads');
  const E: Ent[] = [{ sid: 'hq', name: '본사 공식 (@ggagdugi.official)', url: 'https://www.threads.com/@ggagdugi.official', shares: [] }];
  openStores(rows).forEach((s) => {
    const u = s.links?.threads;
    if (u && !E.some((e) => nUrl(e.url) === nUrl(u))) E.push({ sid: s.id, name: s.name, url: u, shares: [] });
  });
  // 토큰으로 수집했지만 매장 링크에 없는 계정도 보여 준다
  (d?.accounts ?? []).forEach((a) => {
    if (!E.some((e) => thHandle(e.url) === a.handle)) E.push({ sid: a.id, name: `@${a.handle}`, url: `https://www.threads.com/@${a.handle}`, shares: [] });
  });
  const accOf = (e: Ent) => d?.accounts.find((a) => a.handle === thHandle(e.url));
  const cur = sel ? E.filter((e) => e.sid === sel) : E;
  const A = cur.map(accOf);
  const td = today();
  const fol = sumAt(A, 'followers', td);
  const recent = cur
    .flatMap((e) => (accOf(e)?.recent ?? []).map((m) => ({ ...m, acc: short(e.name) })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 20);
  if (!ready) return <MktSkel />;
  return (
    <>
      <SnsBar v={d} busy={busy} onSync={sync} onTab={onTab} />
      {E.length > 1 && (
        <div className="row wrap" style={{ marginBottom: 12 }}>
          <StoreSeg list={E.map((e) => [e.sid, short(e.name)])} cur={sel} onPick={setSel} />
        </div>
      )}
      <div className="grid g4">
        <KpiBox
          l="팔로워"
          v={fol == null ? '—' : fmt(fol)}
          s={
            <>
              오늘 <Delta v={diff(fol, sumAt(A, 'followers', addDays(td, -1)))} /> · 7일 <Delta v={diff(fol, sumAt(A, 'followers', addDays(td, -7)))} />
            </>
          }
        />
        <KpiBox l="스레드 · 조회수" v={`${fmt(sumAt(A, 'posts', td)) || '—'} · ${fmt(sumAt(A, 'views', td) ?? 0)}`} s="최근 게시물 수 · 조회 합계" />
        <KpiBox l="좋아요 · 댓글" v={`${fmt(sumAt(A, 'likes', td) ?? 0)} · ${fmt(sumAt(A, 'comments', td) ?? 0)}`} />
        <KpiBox l="리포스트 · 공유" v={`${fmt(sumAt(A, 'reposts', td) ?? 0)} · ${fmt(sumAt(A, 'shares', td) ?? 0)}`} s="퍼진 정도" />
      </div>
      <TrendCard
        title="팔로워 · 반응 추이"
        mode={mode}
        modes={SNS_MODES}
        onMode={setMode}
        series={[
          { name: '팔로워', color: '#e5432f', at: (dt) => sumAt(A, 'followers', dt) },
          { name: '좋아요(최근 게시물)', color: '#5aa9ff', at: (dt) => sumAt(A, 'likes', dt) },
          { name: '댓글', color: '#2fbf71', at: (dt) => sumAt(A, 'comments', dt) },
        ]}
      />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>게시물별 반응</h3>
        <RecentTable L={recent} showViews names={!sel && E.length > 1} />
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          댓글 응대{' '}
          <span className="r">
            <a href="#" className="sm blu" onClick={(e) => (e.preventDefault(), onTab('reply'))}>
              AI 댓글 관리로 →
            </a>
          </span>
        </h3>
        <div className="xs mut">
          스레드 공식 API 로 최근 게시물의 답글을 가져와 AI 댓글 관리 수신함에 넣어요. 스레드는 계정마다 토큰이 따로 필요해요(계정 · 로그인 › 스레드 › 공식 API 토큰).
        </div>
      </div>
    </>
  );
}

export interface MetricRow {
  date: string;
  storeId: string | null;
  accountId: string | null;
  metrics: Record<string, number>;
}
export interface KkEnt {
  key: string;
  name: string;
  url: string;
  /** 날짜 오름차순 [날짜, 친구 수] */
  pts: [string, number][];
}
/** 그 날짜(포함) 이전 마지막 친구 수 */
export const kkAt = (e: KkEnt, date: string) => {
  let v: number | null = null;
  for (const [d, n] of e.pts) if (d <= date) v = n;
  return v;
};
export const kkSum = (L: KkEnt[], date: string) => {
  const v = L.map((e) => kkAt(e, date)).filter((x): x is number => x != null);
  return v.length ? v.reduce((p, c) => p + c, 0) : null;
};

/** 14일 친구 수 작은 선 */
function Spark({ v }: { v: (number | null)[] }) {
  const n = v.filter((x): x is number => x != null);
  if (n.length < 2) return null;
  const lo = Math.min(...n);
  const hi = Math.max(...n);
  const pts = v
    .map((x, i) => (x == null ? null : `${(i / (v.length - 1)) * 70},${hi === lo ? 10 : 18 - ((x - lo) / (hi - lo)) * 16}`))
    .filter(Boolean)
    .join(' ');
  return (
    <svg width="72" height="20" viewBox="0 0 72 20" aria-hidden>
      <polyline points={pts} fill="none" stroke="#f5c400" strokeWidth="1.6" />
    </svg>
  );
}

/** 카카오톡 채널: 본사 채널 + 매장 채널. 친구 수는 맥미니가 카카오톡 채널 관리자센터에서 30분마다 모은다(SocialMetricDaily kakaoFriends) */
export function KakaoTab({ rows, onTab }: { rows: Store[] | null; onTab: (t: string) => void }) {
  const [mode, setMode] = useState<Mode>('day');
  const [M, setM] = useState<MetricRow[] | null>(null);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패해도 끝)
  const [hq, setHq] = useState<{ id: string; handle: string } | null>(null);
  const td = today();
  const load = useCallback(() => {
    api<MetricRow[]>(`mkt/metrics?from=${addDays(td, -400)}&to=${td}`)
      .then((r) => setM(r.filter((x) => typeof x.metrics?.kakaoFriends === 'number')))
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
    api<{ id: string; platform: string; handle: string; storeIds: string[] }[]>('mkt/accounts')
      .then((L) => setHq(L.find((a) => a.platform === 'kakao_channel' && !a.storeIds.length) ?? null))
      .catch(() => setHq(null));
  }, [td]);
  useEffect(load, [load]);
  const open = openStores(rows);
  const ptsOf = (f: (r: MetricRow) => boolean): [string, number][] => (M ?? []).filter(f).map((r) => [r.date, r.metrics.kakaoFriends]);
  const E: KkEnt[] = [
    ...(hq ? [{ key: 'hq', name: '본사 채널', url: `https://pf.kakao.com/${hq.handle}`, pts: ptsOf((r) => r.accountId === hq.id && !r.storeId) }] : []),
    ...open
      .filter((s) => s.links?.kakao)
      .map((s) => ({ key: s.id, name: s.name, url: s.links!.kakao!, pts: ptsOf((r) => r.storeId === s.id) })),
  ];
  const none = open.filter((s) => !s.links?.kakao);
  const y1 = addDays(td, -1);
  const y7 = addDays(td, -7);
  const y30 = addDays(td, -30);
  const tot = kkSum(E, td);
  const last = (M ?? []).map((r) => r.date).sort().pop();
  const live = E.filter((e) => (kkAt(e, td) ?? 0) >= 1).length;
  const d14 = Array.from({ length: 14 }, (_, i) => addDays(td, i - 13));
  if (!ready) return <MktSkel />;
  return (
    <>
      <SyncBar
        sync={M && last ? { at: `${last}T00:00:00+09:00`, status: 'DONE', error: null } : null}
        onReload={load}
        note="채널 친구 수는 맥미니가 카카오톡 채널 관리자센터에서 30분마다(08~23시) 모아요. 계정 · 로그인 탭에서 카카오톡 채널 맥미니 로그인을 한 번 해 두어야 해요."
      />
      <div className="grid g4">
        <KpiBox l="전체 친구 수" v={tot == null ? '—' : `${fmt(tot)}명`} s={`채널 ${E.length}개 합계`} />
        <KpiBox l="일간 증가" v={tot == null ? <Stacking /> : <Delta v={diff(tot, kkSum(E, y1))} unit="명" />} s="어제 대비" />
        <KpiBox l="주간 증가" v={tot == null ? <Stacking /> : <Delta v={diff(tot, kkSum(E, y7))} unit="명" />} s="7일 전 대비" />
        <KpiBox l="운영 중인 채널" v={`${live} / ${E.length}`} s="친구 1명 이상" />
      </div>
      <TrendCard
        title="친구 수 추이"
        mode={mode}
        modes={SNS_MODES}
        onMode={setMode}
        series={[{ name: '전체 친구', color: '#f5c400', at: (dt) => kkSum(E, dt) }]}
        unit="명"
      />
      <div className="card" style={{ marginTop: 14 }}>
        <h3>매장별 카카오톡 채널</h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>매장</th>
                <th>채널</th>
                <th className="n">친구</th>
                <th className="n">일간</th>
                <th className="n">주간</th>
                <th className="n">30일</th>
                <th>14일</th>
              </tr>
              {E.map((e) => {
                const now = kkAt(e, td);
                return (
                  <tr key={e.key}>
                    <td>{e.name}</td>
                    <td>
                      <a className="sm blu" href={e.url} target="_blank" rel="noreferrer">
                        {e.url.replace(/^https?:\/\//, '')} ↗
                      </a>
                    </td>
                    <td className="n b">{now == null ? dash : fmt(now)}</td>
                    <td className="n">
                      <Delta v={diff(now, kkAt(e, y1))} />
                    </td>
                    <td className="n">
                      <Delta v={diff(now, kkAt(e, y7))} />
                    </td>
                    <td className="n">
                      <Delta v={diff(now, kkAt(e, y30))} />
                    </td>
                    <td>
                      <Spark v={d14.map((d) => kkAt(e, d))} />
                    </td>
                  </tr>
                );
              })}
              {none.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td colSpan={6} className="xs mut">
                    채널 없음 ·{' '}
                    <a href="#" className="blu" onClick={(e) => (e.preventDefault(), onTab('links'))}>
                      매장 링크에서 추가
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="note" style={{ marginTop: 10 }}>
          친구 0명 채널은 카카오맵 매장 등록 때 자동으로 만들어진 채널일 수 있어요. 점주님이 카카오톡 채널 관리자센터에서 운영을 시작하면 친구 수가 쌓입니다.
          {!hq && <> 본사 채널 주소는 매장 링크 탭의 &apos;본사 카카오톡 채널&apos;에 넣어 주세요.</>}
        </div>
      </div>
    </>
  );
}
