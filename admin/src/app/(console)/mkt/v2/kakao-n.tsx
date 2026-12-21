'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon, TbPanel, TbSpark, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { storeShort } from '@/design/brand';
import { addDays, openStores, today, type Store } from '../common';
import { kkAt, kkSum, type KkEnt, type MetricRow } from '../sns';
import { Gain, MktBars, MktEmpty, MktFlow, MktSkN, MktSync, diffOf, md, n0, type Mode } from './mkt-ui';

/**
 * 카카오톡 채널 (2차).
 * 먼저 답하는 것: 친구가 늘고 있나 · 어느 채널이 운영되고 있나(친구 0명 · 채널 없음).
 * 순서: 조절 줄(수집 · 새로고침) → 대표 숫자 | 친구 수 흐름(시안 A · B · C) → 채널별 → 설명
 * API 는 기존 화면(sns.tsx KakaoTab)과 같다: mkt/metrics(kakaoFriends) · mkt/accounts(본사 채널)
 */
export function KakaoN({ rows, go }: { rows: Store[]; go: (k: string) => void }) {
  const top = useOption('mkt_kk_top');
  const [mode, setMode] = useState<Mode>('day');
  const [M, setM] = useState<MetricRow[] | null>(null);
  const [ready, setReady] = useState(false);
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

  if (!ready) return <MktSkN label="카카오톡 친구 수를 불러오는 중" />;

  const open = openStores(rows);
  const ptsOf = (f: (r: MetricRow) => boolean): [string, number][] => (M ?? []).filter(f).map((r) => [r.date, r.metrics.kakaoFriends]);
  const E: KkEnt[] = [
    ...(hq ? [{ key: 'hq', name: '본사 채널', url: `https://pf.kakao.com/${hq.handle}`, pts: ptsOf((r) => r.accountId === hq.id && !r.storeId) }] : []),
    ...open.filter((s) => s.links?.kakao).map((s) => ({ key: s.id, name: storeShort(s.name), url: s.links!.kakao!, pts: ptsOf((r) => r.storeId === s.id) })),
  ];
  const none = open.filter((s) => !s.links?.kakao);
  const y1 = addDays(td, -1);
  const y7 = addDays(td, -7);
  const y30 = addDays(td, -30);
  const tot = kkSum(E, td);
  const last = (M ?? []).map((r) => r.date).sort().pop();
  const live = E.filter((e) => (kkAt(e, td) ?? 0) >= 1);
  const zero = E.filter((e) => kkAt(e, td) === 0);
  const wait = E.filter((e) => kkAt(e, td) == null);
  const d14 = Array.from({ length: 14 }, (_, i) => addDays(td, i - 13));
  // 본사 채널 먼저, 매장은 친구 많은 순
  const L = [...E].sort((a, b) => (a.key === 'hq' ? -1 : b.key === 'hq' ? 1 : (kkAt(b, td) ?? -1) - (kkAt(a, td) ?? -1)));
  const mx = Math.max(1, ...E.map((x) => kkAt(x, td) ?? 0));

  const flow = <MktFlow title="친구 수" note={`채널 ${E.length}개 합계`} mode={mode} onMode={setMode} at={(dt) => kkSum(E, dt)} unit="명" height={264} />;

  return (
    <div className="tb-stack tb-mkt-an">
      <div className="tb-ctl">
        <div className="tb-mkt-ctl-r">
          {last ? <MktSync tone="ok" label="수집됨" sub={`${md(last)} 기준`} /> : <MktSync tone="off" label="수집 전" />}
          <button type="button" className="tb-btn" onClick={load}>
            <Icon name="refresh" size={16} />
            새로고침
          </button>
        </div>
      </div>

      <TbPanel className="tb-hero tb-mkt-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">전체 친구 수 · 채널 {E.length}개</p>
          <p className="tb-hero-v">
            {n0(tot)}
            <span className="tb-u">명</span>
          </p>
          <p className="tb-hero-d tb-mkt-hl">
            <Gain chip v={diffOf(tot, kkSum(E, y7))} unit="명" />
            지난 7일 · 어제보다 <Gain v={diffOf(tot, kkSum(E, y1))} unit="명" />
          </p>
          <dl className="tb-kv">
            <div>
              <dt>운영 중인 채널</dt>
              <dd>
                <span>친구 1명 이상</span>
                {live.length} / {E.length}
              </dd>
            </div>
            <div>
              <dt>친구 0명 채널</dt>
              <dd className={zero.length ? 'tb-mkt-warn' : undefined}>
                {wait.length ? <span>수집 전 {wait.length}곳 빼고</span> : null}
                {zero.length}곳
              </dd>
            </div>
            <div>
              <dt>채널 없는 매장</dt>
              <dd>
                {none.length ? (
                  <button type="button" className="tb-link" onClick={() => go('links')} title="매장 링크에서 채널 주소 넣기">
                    {none.length}곳
                  </button>
                ) : (
                  '없음'
                )}
              </dd>
            </div>
            <div>
              <dt>30일 늘어난 친구</dt>
              <dd>
                <Gain v={diffOf(tot, kkSum(E, y30))} unit="명" />
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          {!E.length ? (
            <MktEmpty
              head="카카오톡 채널이 아직 없어요"
              action={
                <button type="button" className="tb-btn" onClick={() => go('links')}>
                  매장 링크에서 채널 넣기
                </button>
              }
            >
              매장 링크에 카카오톡 채널 주소를 넣으면 다음 수집부터 친구 수가 쌓여요.
            </MktEmpty>
          ) : top === 'b' ? (
            <>
              <header className="tb-sec-h">
                <h2>채널별 친구</h2>
                <p>많은 순 · 오른쪽은 지난 7일</p>
              </header>
              <MktBars
                label="채널별 친구 수"
                wide
                unit="명"
                rows={L.map((e) => ({ k: e.key, name: e.name, v: kkAt(e, td) ?? 0, sub: <Gain v={diffOf(kkAt(e, td), kkAt(e, y7))} /> }))}
              />
            </>
          ) : top === 'c' ? (
            <StatusBoard live={live} zero={[...zero, ...wait]} none={none} go={go} />
          ) : (
            flow
          )}
        </div>
      </TbPanel>

      {top !== 'a' && E.length ? <TbPanel>{flow}</TbPanel> : null}

      <TbPanel title="채널별" note="본사 채널 먼저, 매장은 친구 많은 순">
        <div className="tb-mkt-ch" role="table" aria-label="채널별 친구 수">
          <div className="tb-mkt-ch-h" role="row">
            <span role="columnheader">채널</span>
            <span role="columnheader">친구</span>
            <span role="columnheader" className="r">
              어제보다
            </span>
            <span role="columnheader" className="r">
              7일
            </span>
            <span role="columnheader" className="r">
              30일
            </span>
            <span role="columnheader" className="r">
              14일 흐름
            </span>
          </div>
          {L.map((e) => {
            const now = kkAt(e, td);
            const head = (
              <span role="cell" className="tb-mkt-nm">
                <b>{e.name}</b>
                <a className="tb-mkt-url" href={e.url} target="_blank" rel="noreferrer">
                  {e.url.replace(/^https?:\/\//, '')}
                </a>
              </span>
            );
            // 아직 수집 전인 채널: 빈 숫자 칸을 늘어놓지 않고 한 칸에 글로
            if (now == null)
              return (
                <div key={e.key} className="tb-mkt-ch-r is-wait" role="row">
                  {head}
                  <span role="cell" className="tb-mkt-off">
                    아직 수집 전 · 다음 수집 때 들어와요
                  </span>
                </div>
              );
            return (
              <div key={e.key} className="tb-mkt-ch-r" role="row">
                {head}
                <span role="cell" className="tb-mkt-fol" data-k="친구">
                  <span className="tb-mkt-bar" aria-hidden="true">
                    <i style={{ width: `${((now / mx) * 100).toFixed(1)}%` }} />
                  </span>
                  <b className={now === 0 ? 'tb-mkt-warn' : undefined}>{now === 0 ? '0 · 운영 전' : n0(now)}</b>
                </span>
                <span role="cell" className="r" data-k="어제보다">
                  {now ? <Gain v={diffOf(now, kkAt(e, y1))} /> : null}
                </span>
                <span role="cell" className="r" data-k="7일">
                  {now ? <Gain v={diffOf(now, kkAt(e, y7))} /> : null}
                </span>
                <span role="cell" className="r" data-k="30일">
                  {now ? <Gain v={diffOf(now, kkAt(e, y30))} /> : null}
                </span>
                <span role="cell" className="r">
                  {now ? <TbSpark values={d14.map((x) => kkAt(e, x))} label={`${e.name} 14일 친구 수`} variant="line" /> : null}
                </span>
              </div>
            );
          })}
          {none.map((s) => (
            <div key={s.id} className="tb-mkt-ch-r is-none" role="row">
              <span role="cell" className="tb-mkt-nm">
                <b>{storeShort(s.name)}</b>
              </span>
              <span role="cell" className="tb-mkt-off">
                채널 없음 ·{' '}
                <button type="button" className="tb-link" onClick={() => go('links')}>
                  매장 링크에서 추가
                </button>
              </span>
            </div>
          ))}
        </div>
      </TbPanel>

      <p className="tb-foot">
        채널 친구 수는 맥미니가 카카오톡 채널 관리자센터에서 30분마다(8~23시) 모아요. 계정 · 로그인에서 카카오톡 채널 맥미니 로그인을 한 번 해 두어야 해요. 친구 0명
        채널은 카카오맵 매장 등록 때 자동으로 만들어진 채널일 수 있어요. 점주님이 카카오톡 채널 관리자센터에서 운영을 시작하면 친구 수가 쌓여요.
        {!hq ? ' 본사 채널 주소는 매장 링크의 ‘본사 카카오톡 채널’에 넣어 주세요.' : ''}
      </p>
    </div>
  );
}

/* ---------- 채널 상태 판 (윗부분 시안 C) ---------- */
function StatusBoard({ live: L0, zero, none, go }: { live: KkEnt[]; zero: KkEnt[]; none: Store[]; go: (k: string) => void }) {
  const td = today();
  const live = [...L0].sort((a, b) => (a.key === 'hq' ? -1 : b.key === 'hq' ? 1 : (kkAt(b, td) ?? 0) - (kkAt(a, td) ?? 0)));
  return (
    <>
      <header className="tb-sec-h">
        <h2>채널 상태</h2>
        <p>운영 중 · 친구 0명 · 채널 없음</p>
      </header>
      <div className="tb-mkt-kst">
        <div>
          <h3>
            운영 중 <b>{live.length}</b>
          </h3>
          <ul>
            {live.slice(0, 8).map((e) => (
              <li key={e.key}>
                <span>{e.name}</span>
                <span>{n0(kkAt(e, td))}명</span>
              </li>
            ))}
            {live.length > 8 ? <li>그 밖에 {live.length - 8}곳</li> : null}
          </ul>
        </div>
        <div className={zero.length ? 'is-warn' : undefined}>
          <h3>
            친구 0명 · 수집 전 <b>{zero.length}</b>
          </h3>
          <ul>
            {zero.length ? (
              zero.map((e) => (
                <li key={e.key}>
                  <span>{e.name}</span>
                  <span>{kkAt(e, td) == null ? '수집 전' : '운영 전'}</span>
                </li>
              ))
            ) : (
              <li>없어요</li>
            )}
          </ul>
        </div>
        <div className={none.length ? 'is-warn' : undefined}>
          <h3>
            채널 없음 <b>{none.length}</b>
          </h3>
          <ul>
            {none.length ? (
              none.map((s) => (
                <li key={s.id}>
                  <span>{storeShort(s.name)}</span>
                </li>
              ))
            ) : (
              <li>모든 매장에 채널이 있어요</li>
            )}
          </ul>
          {none.length ? (
            <button type="button" className="tb-link" onClick={() => go('links')} style={{ marginTop: 8 }}>
              매장 링크에서 추가
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}
