'use client';

import { useState } from 'react';
import { Icon, TbPanel, TbSelect, type TbOption } from '@the-besir/ui';
import { useOption } from '@/design/options';
import { storeShort } from '@/design/brand';
import { addDays, igHandle, nUrl, openStores, today, type Store } from '../common';
import { igEntities, short, sumAt, thHandle, useSns, valAt, type Ent, type Num, type Recent, type SAcc, type SnsView } from '../sns';
import { ExtLink, Gain, MktAlert, MktEmpty, MktFlow, MktMore, MktSeg, MktSkN, MktSync, agoText, diffOf, md, n0, type Mode } from './mkt-ui';

/**
 * 인스타 분석 · 스레드 분석 (2차). 같은 틀에 지표만 다르다.
 * 먼저 답하는 것: 팔로워가 늘고 있나 · 어느 계정이 크고 있나 · 어떤 게시물이 반응이 좋았나.
 * 순서: 조절 줄(계정 · 수집) → 알림(토큰 없음 · 수집 실패) → 대표 숫자 | 흐름(시안 A · B · C) → 계정별 → 게시물 반응
 * API 는 기존 화면(sns.tsx)과 같다: mkt/sns/instagram|threads · mkt/sns/sync
 */
type Platform = 'instagram' | 'threads';
type Post = Recent & { acc: string };

const TH_HQ = 'https://www.threads.com/@ggagdugi.official';
/** 스레드: 본사 공식 + 매장 링크의 스레드 주소 + 토큰으로 수집했지만 매장 링크에 없는 계정 (기존과 같다) */
function thEntities(open: Store[], d: SnsView | null): Ent[] {
  const E: Ent[] = [{ sid: 'hq', name: '본사 공식 (@ggagdugi.official)', url: TH_HQ, shares: [] }];
  open.forEach((s) => {
    const u = s.links?.threads;
    if (u && !E.some((e) => nUrl(e.url) === nUrl(u))) E.push({ sid: s.id, name: s.name, url: u, shares: [] });
  });
  (d?.accounts ?? []).forEach((a) => {
    if (!E.some((e) => thHandle(e.url) === a.handle)) E.push({ sid: a.id, name: `@${a.handle}`, url: `https://www.threads.com/@${a.handle}`, shares: [] });
  });
  return E;
}
const nameOf = (e: Ent | undefined) => (e ? storeShort(short(e.name)) : '');

const METRICS: Record<Platform, readonly (readonly [Num, string])[]> = {
  instagram: [
    ['followers', '팔로워'],
    ['following', '팔로잉'],
    ['likes', '하트'],
    ['comments', '댓글'],
  ],
  threads: [
    ['followers', '팔로워'],
    ['views', '조회'],
    ['likes', '좋아요'],
    ['comments', '댓글'],
    ['reposts', '리포스트'],
    ['shares', '공유'],
  ],
};
const UNIT: Partial<Record<Num, string>> = { followers: '명', following: '명', views: '회', reposts: '회', shares: '회' };
const unitOf = (k: Num) => UNIT[k] ?? '개';
const score = (m: Recent) => m.likes + m.comments + (m.reposts ?? 0) + (m.shares ?? 0);
const dayOf = (iso: string) => md(new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10));

export function SnsN({ platform, rows, go }: { platform: Platform; rows: Store[]; go: (k: string) => void }) {
  const top = useOption('mkt_sns_top');
  const ig = platform === 'instagram';
  const { d, ready, busy, sync } = useSns(platform);
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState<Mode>('day');
  const [metric, setMetric] = useState<Num>('followers');
  if (!ready) return <MktSkN label={ig ? '인스타 숫자를 불러오는 중' : '스레드 숫자를 불러오는 중'} />;

  const open = openStores(rows);
  const E = ig ? igEntities(open) : thEntities(open, d);
  const hOf = ig ? igHandle : thHandle;
  const accOf = (e: Ent) => d?.accounts.find((a) => a.handle === hOf(e.url));
  const cur = sel ? E.filter((e) => e.sid === sel) : E;
  const A = cur.map(accOf);
  const td = today();
  const y1 = addDays(td, -1);
  const y7 = addDays(td, -7);
  const at = (k: Num, dt = td) => sumAt(A, k, dt);
  const fol = at('followers');
  const likes = at('likes');
  const nRecent = at('recentN');
  const st = d?.status ?? [];
  const bad = st.filter((x) => x.status === 'login_failed' || x.status === 'expired');
  const last = st.map((x) => x.checkedAt).filter((x): x is string => !!x).sort().pop() ?? null;
  const scope = sel ? nameOf(cur[0]) : `전체 계정 ${E.length}개`;
  const options: TbOption[] = [{ value: '', label: '전체 계정' }, ...E.map((e) => ({ value: e.sid, label: nameOf(e) }))];
  const posts: Post[] = cur.flatMap((e) => (accOf(e)?.recent ?? []).map((m) => ({ ...m, acc: nameOf(e) })));
  const pick = (sid: string) => setSel((c) => (c === sid ? '' : sid));
  const name = ig ? '인스타' : '스레드';

  // 대표 숫자 칸 높이에 맞춘 차트 높이 (인스타는 이름 · 값 줄이 하나 더 많다)
  const flow = (height: number) => (
    <MktFlow
      title="흐름"
      note={scope}
      metrics={METRICS[platform]}
      metric={metric}
      onMetric={setMetric}
      mode={mode}
      onMode={setMode}
      at={(dt) => at(metric, dt)}
      unit={unitOf(metric)}
      height={height}
    />
  );

  return (
    <div className="tb-stack tb-mkt-an">
      <div className="tb-ctl">
        {E.length > 1 ? <TbSelect label="계정" value={sel} options={options} onChange={setSel} searchable /> : null}
        <div className="tb-mkt-ctl-r">
          {!d ? (
            <MktSync tone="off" label="불러오지 못함" />
          ) : !d.connected ? (
            <MktSync tone="warn" label="토큰 없음" />
          ) : bad.length ? (
            <MktSync tone="risk" label={`수집 실패 ${bad.length}`} sub={`마지막 수집 ${agoText(last)}`} />
          ) : (
            <MktSync tone="ok" label="수집됨" sub={agoText(last)} />
          )}
          <button type="button" className="tb-btn" onClick={() => void sync()} disabled={busy || !d?.connected}>
            <Icon name="refresh" size={16} />
            {busy ? '수집 중…' : '지금 수집'}
          </button>
        </div>
      </div>

      {d && !d.connected ? (
        <MktAlert
          tone="info"
          head="토큰 없음"
          action={
            <button type="button" className="tb-btn" onClick={() => go('acct')}>
              계정 · 로그인에서 넣기
            </button>
          }
        >
          {name} 공식 API 토큰을 넣으면 1시간마다 숫자와 댓글을 가져와요.
        </MktAlert>
      ) : bad.length ? (
        <MktAlert
          tone="risk"
          head={`수집 실패 ${bad.length}`}
          action={
            <button type="button" className="tb-btn" onClick={() => go('acct')}>
              계정 · 로그인에서 다시 넣기
            </button>
          }
        >
          {bad.map((x) => x.message || x.scope).join(' · ')}
        </MktAlert>
      ) : null}

      <TbPanel className="tb-hero tb-mkt-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">팔로워 · {scope}</p>
          <p className="tb-hero-v">
            {n0(fol)}
            <span className="tb-u">명</span>
          </p>
          <p className="tb-hero-d tb-mkt-hl">
            <Gain chip v={diffOf(fol, at('followers', y7))} unit="명" />
            지난 7일 · 오늘 <Gain v={diffOf(fol, at('followers', y1))} unit="명" />
          </p>
          {ig ? (
            <dl className="tb-kv">
              <div>
                <dt>팔로잉</dt>
                <dd>{n0(at('following'))}명</dd>
              </div>
              <div>
                <dt>게시물</dt>
                <dd>{n0(at('posts'))}개</dd>
              </div>
              <div>
                <dt>하트</dt>
                <dd>
                  <span>최근 게시물 {n0(nRecent ?? 0)}개</span>
                  {n0(likes ?? 0)}개
                </dd>
              </div>
              <div>
                <dt>댓글</dt>
                <dd>
                  <span>최근 게시물</span>
                  {n0(at('comments') ?? 0)}개
                </dd>
              </div>
              <div>
                <dt>게시물당 하트</dt>
                <dd>{likes != null && nRecent ? `${n0(Math.round(likes / nRecent))}개` : '—'}</dd>
              </div>
            </dl>
          ) : (
            <dl className="tb-kv">
              <div>
                <dt>스레드</dt>
                <dd>{n0(at('posts'))}개</dd>
              </div>
              <div>
                <dt>조회</dt>
                <dd>
                  <span>최근 게시물</span>
                  {n0(at('views') ?? 0)}회
                </dd>
              </div>
              <div>
                <dt>좋아요 · 댓글</dt>
                <dd>
                  {n0(likes ?? 0)} · {n0(at('comments') ?? 0)}
                </dd>
              </div>
              <div>
                <dt>리포스트 · 공유</dt>
                <dd>
                  <span>퍼진 정도</span>
                  {n0(at('reposts') ?? 0)} · {n0(at('shares') ?? 0)}
                </dd>
              </div>
            </dl>
          )}
        </div>
        <div className="tb-hero-c">
          {top === 'b' ? (
            <AccountBoard E={E} accOf={accOf} sel={sel} onPick={pick} ig={ig} />
          ) : top === 'c' ? (
            <TopPosts posts={posts} ig={ig} />
          ) : (
            flow(ig ? 304 : 264)
          )}
        </div>
      </TbPanel>

      {top !== 'a' ? <TbPanel>{flow(264)}</TbPanel> : null}

      <AccountRows E={E} accOf={accOf} sel={sel} onPick={pick} ig={ig} connected={!!d?.connected} open={open} go={go} />

      <PostsPanel posts={posts} ig={ig} connected={!!d?.connected} busy={busy} onSync={() => void sync()} go={go} />

      <p className="tb-foot">
        {ig
          ? '숫자와 댓글은 인스타 공식 API 로 하루 세 번 가져와요. 하트 · 댓글은 계정마다 최근 게시물 12개 합계이고, 리포스트 · 공유는 인스타가 공개하지 않아요. 새 댓글은 AI 댓글 관리 수신함에 들어가고, 영업시간 · 가격 · 예약처럼 사실을 묻는 댓글은 본사 확인으로 표시돼요.'
          : '스레드 공식 API 로 최근 게시물의 숫자와 답글을 가져와 AI 댓글 관리 수신함에 넣어요. 스레드는 계정마다 토큰이 따로 필요해요(계정 · 로그인 › 스레드 › 공식 API 토큰).'}
      </p>
    </div>
  );
}

/* ---------- 계정 판 (윗부분 시안 B) ---------- */
function AccountBoard({ E, accOf, sel, onPick, ig }: { E: Ent[]; accOf: (e: Ent) => SAcc | undefined; sel: string; onPick: (sid: string) => void; ig: boolean }) {
  const td = today();
  const y7 = addDays(td, -7);
  // 숫자를 가져온 계정만 칸으로, 못 가져온 계정은 마지막 한 칸에 모은다
  const live = E.filter((e) => accOf(e));
  const miss = E.filter((e) => !accOf(e));
  return (
    <>
      <header className="tb-sec-h">
        <h2>계정 한눈에</h2>
        <p>칸을 누르면 그 계정만 봐요</p>
        <div className="tb-sec-a tb-legend">
          <span>
            <i className="tb-sw tb-mkt-sw-risk" />
            7일 사이 줄어듦
          </span>
          <span>
            <i className="tb-sw tb-mkt-sw-warn" />
            숫자를 못 가져옴
          </span>
        </div>
      </header>
      <div className="tb-mkt-board">
        {live.map((e) => {
          const a = accOf(e);
          const f = valAt(a, 'followers', td);
          const g7 = diffOf(f, valAt(a, 'followers', y7));
          const lk = valAt(a, 'likes', td);
          const n = valAt(a, 'recentN', td);
          const tone = (g7 ?? 0) < 0 ? 'is-risk' : '';
          return (
            <button key={e.sid} type="button" className={`tb-mkt-cell ${tone}`} aria-pressed={sel === e.sid} onClick={() => onPick(e.sid)} title={e.shares.length ? `같이 쓰는 매장: ${e.shares.map(storeShort).join(', ')}` : undefined}>
              <span className="n">
                <span>{nameOf(e)}</span>
                {e.shares.length ? <em>+{e.shares.length}곳</em> : null}
              </span>
              <span className="v">{f == null ? '—' : `${n0(f)}명`}</span>
              <span className="s">
                <span>
                  7일 <Gain v={g7} />
                </span>
                <span>{ig ? `게시물당 하트 ${lk != null && n ? n0(Math.round(lk / n)) : '—'}` : `조회 ${n0(valAt(a, 'views', td))}`}</span>
              </span>
            </button>
          );
        })}
        {miss.length ? (
          <div className="tb-mkt-cell is-warn is-miss" title={miss.map(nameOf).join(', ')}>
            <span className="n">
              <span>숫자를 못 가져온 계정</span>
            </span>
            <span className="v">{miss.length}곳</span>
            <span className="s">
              <span>
                {nameOf(miss[0])}
                {miss.length > 1 ? ` 외 ${miss.length - 1}곳` : ''}
              </span>
            </span>
          </div>
        ) : null}
      </div>
    </>
  );
}

/* ---------- 반응 좋은 게시물 다섯 (윗부분 시안 C) ---------- */
function TopPosts({ posts, ig }: { posts: Post[]; ig: boolean }) {
  const cut = addDays(today(), -30);
  const L = posts
    .filter((m) => m.at.slice(0, 10) >= cut)
    .sort((a, b) => score(b) - score(a))
    .slice(0, 5);
  return (
    <>
      <header className="tb-sec-h">
        <h2>반응 좋은 게시물</h2>
        <p>최근 30일 · {ig ? '하트 + 댓글' : '좋아요 + 댓글 + 리포스트 + 공유'} 순</p>
      </header>
      {L.length ? (
        <ol className="tb-mkt-top">
          {L.map((m, i) => (
            <li key={m.id}>
              <span className="i">{i + 1}</span>
              <div>
                <p>{m.text || '(글 없음)'}</p>
                <span className="m">
                  {m.acc} · {dayOf(m.at)}
                  {!ig && m.views != null ? ` · 조회 ${n0(m.views)}` : ''}
                </span>
              </div>
              <span className="k">
                <b>
                  {ig ? '하트' : '좋아요'} {n0(m.likes)}
                </b>
                <span>
                  댓글 {n0(m.comments)}
                  {!ig ? ` · 리포스트 ${n0(m.reposts ?? 0)}` : ''}
                </span>
              </span>
              {m.url ? <ExtLink href={m.url} label="게시물 열기" /> : <span />}
            </li>
          ))}
        </ol>
      ) : (
        <MktEmpty head="최근 30일 게시물이 없어요">게시물을 올리면 다음 수집 때 반응이 들어와요.</MktEmpty>
      )}
    </>
  );
}

/* ---------- 계정별 줄 ---------- */
function AccountRows({
  E,
  accOf,
  sel,
  onPick,
  ig,
  connected,
  open,
  go,
}: {
  E: Ent[];
  accOf: (e: Ent) => SAcc | undefined;
  sel: string;
  onPick: (sid: string) => void;
  ig: boolean;
  connected: boolean;
  open: Store[];
  go: (k: string) => void;
}) {
  const [tbl, setTbl] = useState(false);
  const td = today();
  const y7 = addDays(td, -7);
  const mx = Math.max(1, ...E.map((e) => valAt(accOf(e), 'followers', td) ?? 0));
  const none = ig ? open.filter((s) => !s.links?.insta) : [];
  const L = [...E].sort((a, b) => (a.sid === 'hq' ? -1 : b.sid === 'hq' ? 1 : (valAt(accOf(b), 'followers', td) ?? -1) - (valAt(accOf(a), 'followers', td) ?? -1)));
  // 숫자를 가져온 계정만 줄로 보이고, 못 가져온 계정은 아래 한 칸에 이름만 모은다 (줄마다 — 가 늘어서지 않게)
  const live = L.filter((e) => accOf(e));
  const miss = L.filter((e) => !accOf(e));
  return (
    <TbPanel title="계정별" note={ig ? '하트 · 댓글은 계정마다 최근 게시물 12개 합계' : '조회 · 좋아요는 최근 게시물 합계'}>
      {live.length ? (
        <div className="tb-mkt-ac" role="table" aria-label="계정별 숫자">
          <div className="tb-mkt-ac-h" role="row">
            <span role="columnheader">계정</span>
            <span role="columnheader">팔로워</span>
            <span role="columnheader" className="r">
              7일
            </span>
            <span role="columnheader" className="r">
              {ig ? '게시물' : '스레드'}
            </span>
            <span role="columnheader" className="r">
              {ig ? '게시물당 하트' : '조회'}
            </span>
            <span role="columnheader" className="r">
              {ig ? '댓글' : '좋아요'}
            </span>
            <span role="columnheader">
              <span className="tb-sr">계정 열기</span>
            </span>
          </div>
          {live.map((e) => {
            const a = accOf(e);
            const f = valAt(a, 'followers', td);
            const lk = valAt(a, 'likes', td);
            const n = valAt(a, 'recentN', td);
            const nm = nameOf(e);
            return (
              <div key={e.sid} className={`tb-mkt-ac-r ${sel === e.sid ? 'is-on' : ''}`} role="row">
                <span role="cell">
                  <button
                    type="button"
                    className="tb-mkt-nm"
                    aria-pressed={sel === e.sid}
                    onClick={() => {
                      onPick(e.sid);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    <b>{nm}</b>
                    {e.shares.length ? (
                      <span title={e.shares.map(storeShort).join(', ')}>같이 쓰는 매장 {e.shares.length}곳</span>
                    ) : nm.startsWith('@') ? (
                      <span>매장 링크에 없는 계정</span>
                    ) : (
                      <span>@{a?.handle ?? (ig ? igHandle(e.url) : thHandle(e.url))}</span>
                    )}
                  </button>
                </span>
                <span role="cell" className="tb-mkt-fol" data-k="팔로워">
                  <span className="tb-mkt-bar" aria-hidden="true">
                    <i style={{ width: `${(((f ?? 0) / mx) * 100).toFixed(1)}%` }} />
                  </span>
                  <b>{n0(f)}</b>
                </span>
                <span role="cell" className="r" data-k="7일">
                  <Gain v={diffOf(f, valAt(a, 'followers', y7))} />
                </span>
                <span role="cell" className="r" data-k={ig ? '게시물' : '스레드'}>
                  {n0(valAt(a, 'posts', td))}
                </span>
                <span role="cell" className="r" data-k={ig ? '평균 하트' : '조회'}>
                  {ig ? (lk != null && n ? n0(Math.round(lk / n)) : '—') : n0(valAt(a, 'views', td))}
                </span>
                <span role="cell" className="r" data-k={ig ? '댓글' : '좋아요'}>
                  {ig ? n0(valAt(a, 'comments', td)) : n0(lk)}
                </span>
                <span role="cell">
                  <ExtLink href={e.url} label={`${nm} ${ig ? '인스타' : '스레드'} 열기`} />
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
      {miss.length ? (
        <div className="tb-mkt-miss">
          <div>
            <b>
              {!connected ? '토큰을 넣기 전' : ig ? '숫자를 못 가져온 계정' : '토큰 없는 계정'} {miss.length}곳
            </b>
            <p>{miss.map(nameOf).join(' · ')}</p>
            <p>
              {!connected
                ? '공식 API 토큰을 넣으면 다음 수집부터 숫자가 들어와요.'
                : ig
                  ? '비즈니스 계정으로 바꿔 본사 페이스북 페이지에 연결하면 다음 수집부터 들어와요.'
                  : '스레드는 계정마다 토큰이 따로 필요해요. 넣으면 다음 수집부터 들어와요.'}
            </p>
          </div>
          {!ig || !connected ? (
            <button type="button" className="tb-btn" onClick={() => go('acct')}>
              계정 · 로그인에서 넣기
            </button>
          ) : null}
        </div>
      ) : null}
      {none.length ? (
        <div className="tb-mkt-miss">
          <div>
            <b>인스타가 없는 매장 {none.length}곳</b>
            <p>{none.map((s) => storeShort(s.name)).join(' · ')}</p>
          </div>
          <button type="button" className="tb-btn" onClick={() => go('links')}>
            매장 링크에서 추가
          </button>
        </div>
      ) : null}
      {tbl ? <AccountTable E={L} accOf={accOf} ig={ig} /> : null}
      <MktMore open={tbl} onToggle={() => setTbl((v) => !v)}>
        계정별 숫자 표 {tbl ? '접기' : '펼쳐 보기'}
      </MktMore>
    </TbPanel>
  );
}

function AccountTable({ E, accOf, ig }: { E: Ent[]; accOf: (e: Ent) => SAcc | undefined; ig: boolean }) {
  const td = today();
  const y7 = addDays(td, -7);
  const v = (a: SAcc | undefined, k: Num) => n0(valAt(a, k, td));
  return (
    <div className="tb-mkt-tw">
      <div className="tb-tw">
        <table className="tb-table tb-table-mx">
          <thead>
            <tr>
              <th className="l pin-l">계정</th>
              <th>팔로워</th>
              {ig ? <th>팔로잉</th> : null}
              <th>{ig ? '게시물' : '스레드'}</th>
              {!ig ? <th>조회</th> : null}
              <th>{ig ? '하트' : '좋아요'}</th>
              <th>댓글</th>
              {ig ? <th>평균 하트</th> : null}
              {!ig ? <th>리포스트</th> : null}
              {!ig ? <th>공유</th> : null}
              <th>7일 팔로워</th>
            </tr>
          </thead>
          <tbody>
            {E.map((e) => {
              const a = accOf(e);
              const f = valAt(a, 'followers', td);
              const lk = valAt(a, 'likes', td);
              const n = valAt(a, 'recentN', td);
              const g7 = f == null ? null : diffOf(f, valAt(a, 'followers', y7));
              return (
                <tr key={e.sid}>
                  <td className="l pin-l">{nameOf(e)}</td>
                  <td className="b">{n0(f)}</td>
                  {ig ? <td>{v(a, 'following')}</td> : null}
                  <td>{v(a, 'posts')}</td>
                  {!ig ? <td>{v(a, 'views')}</td> : null}
                  <td>{n0(lk)}</td>
                  <td>{v(a, 'comments')}</td>
                  {ig ? <td>{lk != null && n ? n0(Math.round(lk / n)) : '—'}</td> : null}
                  {!ig ? <td>{v(a, 'reposts')}</td> : null}
                  {!ig ? <td>{v(a, 'shares')}</td> : null}
                  <td className={g7 == null ? undefined : g7 > 0 ? 'tb-up' : g7 < 0 ? 'tb-down' : undefined}>{g7 == null ? '—' : g7 > 0 ? `+${n0(g7)}` : n0(g7)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- 게시물 반응: 최근 순 · 반응 순 ---------- */
function PostsPanel({
  posts,
  ig,
  connected,
  busy,
  onSync,
  go,
}: {
  posts: Post[];
  ig: boolean;
  connected: boolean;
  busy: boolean;
  onSync: () => void;
  go: (k: string) => void;
}) {
  const [sort, setSort] = useState<'recent' | 'top'>('recent');
  const [more, setMore] = useState(false);
  const L = (sort === 'top' ? [...posts].sort((a, b) => score(b) - score(a)) : [...posts].sort((a, b) => b.at.localeCompare(a.at))).slice(0, 20);
  const shown = L.slice(0, more ? 20 : 8);
  const n = ig ? 2 : 5;
  const best = Math.max(0, ...L.map((m) => m.likes));
  return (
    <TbPanel
      title={ig ? '최근 게시물 반응' : '게시물별 반응'}
      note={sort === 'top' ? '반응 많은 20개' : '최근 20개'}
      actions={
        <>
          <MktSeg
            label="줄 세우기"
            items={[
              ['recent', '최근 순'],
              ['top', '반응 순'],
            ]}
            value={sort}
            onChange={(k) => {
              setSort(k);
              setMore(false);
            }}
          />
          <button type="button" className="tb-btn tb-btn-text" onClick={() => go('reply')}>
            AI 댓글 관리로
            <Icon name="chevR" size={16} />
          </button>
        </>
      }
    >
      {L.length ? (
        <div className="tb-mkt-po" role="table" aria-label="게시물 반응" style={{ ['--n' as string]: n }}>
          <div className="tb-mkt-po-h" role="row">
            <span role="columnheader">날짜</span>
            <span role="columnheader">계정</span>
            <span role="columnheader">내용</span>
            {!ig ? (
              <span role="columnheader" className="r">
                조회
              </span>
            ) : null}
            <span role="columnheader" className="r">
              {ig ? '하트' : '좋아요'}
            </span>
            <span role="columnheader" className="r">
              댓글
            </span>
            {!ig ? (
              <span role="columnheader" className="r">
                리포스트
              </span>
            ) : null}
            {!ig ? (
              <span role="columnheader" className="r">
                공유
              </span>
            ) : null}
            <span role="columnheader">
              <span className="tb-sr">게시물 열기</span>
            </span>
          </div>
          {shown.map((m) => (
            <div key={`${m.acc}-${m.id}`} className="tb-mkt-po-r" role="row">
              <span role="cell" className="d">
                {dayOf(m.at)}
              </span>
              <span role="cell" className="a" title={m.acc}>
                {m.acc}
              </span>
              <span role="cell" className="t" title={m.text}>
                <span className="tx">{m.text || <span className="tb-mkt-off">(글 없음)</span>}</span>
                {/* 좁은 화면에서는 계정 칸을 숨기고 글 아래에 계정을 적는다 */}
                <small className="ac">{m.acc}</small>
              </span>
              {!ig ? (
                <span role="cell" className="r" data-k="조회">
                  {n0(m.views ?? 0)}
                </span>
              ) : null}
              <span role="cell" data-k={ig ? '하트' : '좋아요'} className={`r v ${m.likes === best && best > 0 ? 'is-top' : ''}`}>
                {n0(m.likes)}
              </span>
              <span role="cell" className="r" data-k="댓글">
                {n0(m.comments)}
              </span>
              {!ig ? (
                <span role="cell" className="r" data-k="리포스트">
                  {n0(m.reposts ?? 0)}
                </span>
              ) : null}
              {!ig ? (
                <span role="cell" className="r" data-k="공유">
                  {n0(m.shares ?? 0)}
                </span>
              ) : null}
              <span role="cell">{m.url ? <ExtLink href={m.url} label="게시물 열기" /> : null}</span>
            </div>
          ))}
        </div>
      ) : (
        <MktEmpty
          head="게시물 데이터가 아직 없어요"
          action={
            connected ? (
              <button type="button" className="tb-btn" onClick={onSync} disabled={busy}>
                {busy ? '수집 중…' : '지금 수집'}
              </button>
            ) : undefined
          }
        >
          {connected ? '지금 수집을 누르면 최근 게시물을 가져와요.' : '토큰을 넣으면 다음 수집부터 들어와요.'}
        </MktEmpty>
      )}
      {L.length > 8 ? (
        <MktMore open={more} onToggle={() => setMore((v) => !v)}>
          {more ? '8개만 보기' : `${L.length - 8}개 더 보기`}
        </MktMore>
      ) : null}
    </TbPanel>
  );
}
