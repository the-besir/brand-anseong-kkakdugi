'use client';

import { useRef, useState } from 'react';
import { TbPanel, toast } from '@the-besir/ui';
import { useOption } from '@/design/options';
import { storeShort } from '@/design/brand';
import { dt, type Req } from '../notice-lib';
import { NoticeDialog } from './dialog-n';
import { GRP, agoLabel, grpOf, hLabel, hoursSince, reqModel, waitLabel, type Grp, type ReqM } from './model';
import { Lv } from './parts-n';

/* =====================================================================
 * 점주 요청 탭 (?tab=req): 답이 필요한 것이 먼저.
 *   ① 요청함 (선택지 notice_req): A 받은편지함 두 칸 · B 답장 카드 · C 상태 판
 *      맨 위에 '답을 기다리는 요청 N건'(큰 숫자), 줄 순서는 답 필요(오래 기다린 순) → 처리 중 → 끝남
 *   ② 요청 흐름: 처리 중 · 이번 주 끝낸 것 · 첫 답변까지 평균 · 종류별 막대
 * 답장은 옛 화면과 같은 API(owner-requests/:id PATCH): 답변 보내기 = 처리 중, 완료로 닫기 = 완료
 * ===================================================================== */

export type SendReq = (r: Req, status: 'doing' | 'done', answer: string) => Promise<boolean>;
export interface StoreCtx {
  id: string;
  title: string;
  kind: string;
  verb: string;
}
export interface RA {
  canWrite: boolean;
  send: SendReq;
  drafts: Record<string, string>;
  setDraft: (id: string, v: string) => void;
  /** 이 매장이 아직 확인 · 서명하지 않은 진행 중 공지 · 동의서 */
  unread: (storeName: string) => StoreCtx[];
  onNotice: (id: string) => void;
}

const tail = (r: Req, now: number) => {
  const g = grpOf(r);
  if (g === 'need') return waitLabel(r.createdAt, now);
  if (g === 'doing') return r.answeredAt ? `답함 · ${agoLabel(r.answeredAt, now)}` : '처리 중';
  return agoLabel(r.answeredAt ?? r.createdAt, now);
};
const late = (r: Req, now: number) => grpOf(r) === 'need' && hoursSince(r.createdAt, now) >= 24;

/* ---------- 맨 위 큰 숫자 ---------- */
function ReqHead({ m, now }: { m: ReqM; now: number }) {
  const o = m.oldest;
  return (
    <div className="tb-notice-rh">
      <p className="tb-hero-l">답을 기다리는 점주 요청</p>
      <p className="tb-hero-v">
        {m.need.length}
        <span className="tb-u">건</span>
      </p>
      <p className="tb-hero-d">
        {o ? (
          <>
            <Lv tone={late(o, now) ? 'warn' : ''}>가장 오래 {waitLabel(o.createdAt, now)}</Lv>
            <span>{storeShort(o.storeName)} · {o.kind}</span>
          </>
        ) : (
          <span>새로 들어온 요청에 모두 답했어요</span>
        )}
      </p>
    </div>
  );
}

/* ---------- 답장 칸 ---------- */
function ReqForm({ r, ra, rows = 4, after }: { r: Req; ra: RA; rows?: number; after?: (ok: boolean, st: 'doing' | 'done') => void }) {
  const [busy, setBusy] = useState(false);
  const v = ra.drafts[r.id] ?? '';
  if (!ra.canWrite) return <p className="tb-notice-ro">답장은 점주 소통 쓰기 권한이 있어야 해요</p>;
  const go = async (st: 'doing' | 'done') => {
    if (st === 'doing' && !v.trim()) return toast('답변을 적어 주세요');
    setBusy(true);
    const ok = await ra.send(r, st, v.trim());
    setBusy(false);
    after?.(ok, st);
  };
  return (
    <div className="tb-notice-rf">
      <textarea
        className="tb-in tb-notice-ta"
        rows={rows}
        aria-label={`${storeShort(r.storeName)} 요청에 답장`}
        placeholder={r.answer ? '답변 고쳐 쓰기' : '답변 쓰기 · 점주 앱 요청 탭과 알림으로 가요'}
        value={v}
        onChange={(e) => ra.setDraft(r.id, e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void go('doing');
        }}
      />
      <div className="a">
        <span className="h">{r.status === 'done' ? '끝난 요청이에요. 답변을 보내면 다시 처리 중이 돼요' : '답변을 보내면 처리 중, 일이 끝나면 완료로 닫아요'}</span>
        {r.status !== 'done' ? (
          <button type="button" className="tb-btn" disabled={busy} onClick={() => void go('done')}>
            완료로 닫기
          </button>
        ) : null}
        <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void go('doing')}>
          답변 보내기
        </button>
      </div>
    </div>
  );
}

/* ---------- 고른 요청 읽기 + 답장 ---------- */
function ReqPane({ r, all, ra, now, after, head = true }: { r: Req; all: Req[]; ra: RA; now: number; after?: (ok: boolean, st: 'doing' | 'done') => void; head?: boolean }) {
  const g = grpOf(r);
  const others = all.filter((x) => x.storeName === r.storeName && x.id !== r.id);
  const unread = ra.unread(r.storeName);
  return (
    <div className="tb-notice-pane">
      {head ? (
        <header className="h">
          <div>
            <h3>{storeShort(r.storeName)}</h3>
            <p>
              {r.userName} · {r.kind}
            </p>
          </div>
          <Lv tone={GRP[g][1]}>{GRP[g][0]}</Lv>
        </header>
      ) : null}
      <p className="meta">
        {dt(r.createdAt)}에 받음
        {g === 'need' ? <span className={late(r, now) ? 'is-late' : ''}> · {waitLabel(r.createdAt, now)} 기다려요</span> : null}
      </p>
      <p className="q">{r.body}</p>
      {r.answer ? (
        <div className="ans">
          <p className="k">본사 답변 · {dt(r.answeredAt)}</p>
          <p className="t">{r.answer}</p>
        </div>
      ) : null}
      <ReqForm r={r} ra={ra} after={after} />
      <div className="oth">
        <p className="k">{storeShort(r.storeName)} 참고</p>
        <ul>
          {others.map((x) => (
            <li key={x.id}>
              <span className="kd">다른 요청 · {x.kind}</span>
              <span className="b">{x.body}</span>
              <Lv tone={GRP[grpOf(x)][1]}>{GRP[grpOf(x)][0]}</Lv>
            </li>
          ))}
          {unread.map((x) => (
            <li key={x.id}>
              <span className="kd">{x.kind}</span>
              <button type="button" className="b" onClick={() => ra.onNotice(x.id)}>
                {x.title}
              </button>
              <Lv tone="warn">아직 {x.verb} 안 함</Lv>
            </li>
          ))}
          {!others.length && !unread.length ? <li className="none">다른 요청이 없고, 진행 중인 공지 · 동의서는 모두 확인했어요</li> : null}
        </ul>
      </div>
    </div>
  );
}

type F = Grp | 'all';
function Chips({ m, f, setF }: { m: ReqM; f: F; setF: (f: F) => void }) {
  const cs: [F, string, number][] = [
    ['need', '답 필요', m.need.length],
    ['doing', '처리 중', m.doing.length],
    ['done', '끝남', m.done.length],
    ['all', '전체', m.ordered.length],
  ];
  return (
    <div className="tb-chips" role="group" aria-label="상태로 거르기">
      {cs.map(([k, l, n]) => (
        <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
          {l} {n}
        </button>
      ))}
    </div>
  );
}
const listOf = (m: ReqM, f: F) => (f === 'all' ? m.ordered : f === 'need' ? m.need : f === 'doing' ? m.doing : m.done);

/* ---------- A 받은편지함: 왼쪽 줄 · 오른쪽 읽기와 답장 ---------- */
function Inbox({ m, ra, now }: { m: ReqM; ra: RA; now: number }) {
  const [f, setF] = useState<F>(m.need.length ? 'need' : 'all');
  const L = listOf(m, f);
  const [pick, setPick] = useState<string | null>(null);
  const cur = L.find((r) => r.id === pick) ?? L[0] ?? null;
  const paneRef = useRef<HTMLDivElement>(null);
  // 좁은 창에서는 목록 아래에 답장 칸이 붙는다. 고르면 답장 칸이 보이게 내린다
  const choose = (id: string) => {
    setPick(id);
    const el = paneRef.current;
    if (el && el.getBoundingClientRect().top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const after = (ok: boolean, st: 'doing' | 'done') => {
    if (!ok || !cur) return;
    // 지금 거름에서 빠지면 다음 요청으로 넘어간다
    if (f === 'all' || f === st) return;
    const i = L.findIndex((r) => r.id === cur.id);
    setPick(L[i + 1]?.id ?? L[i - 1]?.id ?? null);
  };
  return (
    <TbPanel className="tb-notice-ib">
      <div className="l">
        <ReqHead m={m} now={now} />
        <Chips m={m} f={f} setF={(k) => { setF(k); setPick(null); }} />
        {L.length ? (
          <ul className="tb-notice-q" aria-label="요청 목록">
            {L.map((r) => (
              <li key={r.id}>
                <button type="button" aria-current={cur?.id === r.id ? 'true' : undefined} onClick={() => choose(r.id)}>
                  <span className="t">
                    <b>{storeShort(r.storeName)}</b>
                    <span className="kd">{r.kind}</span>
                    <span className={`w ${late(r, now) ? 'is-late' : ''}`}>{tail(r, now)}</span>
                  </span>
                  <span className="b">{r.body}</span>
                  {f === 'all' ? <Lv tone={GRP[grpOf(r)][1]}>{GRP[grpOf(r)][0]}</Lv> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="tb-empty">{f === 'need' ? '답이 필요한 요청이 없어요' : '해당하는 요청이 없어요'}</p>
        )}
      </div>
      <div className="r" ref={paneRef}>
        {cur ? (
          <ReqPane key={cur.id} r={cur} all={m.ordered} ra={ra} now={now} after={after} />
        ) : (
          <div className="tb-notice-none">
            <p>{f === 'need' ? '새로 들어온 요청에 모두 답했어요. 처리 중인 요청은 위 칩에서 볼 수 있어요.' : '왼쪽에서 요청을 고르면 여기서 읽고 답장해요.'}</p>
          </div>
        )}
      </div>
    </TbPanel>
  );
}

/* ---------- B 답장 카드 ---------- */
function Cards({ m, ra, now }: { m: ReqM; ra: RA; now: number }) {
  const [open, setOpen] = useState<string | null>(null);
  const rest = [...m.doing, ...m.done];
  return (
    <TbPanel className="tb-notice-rq is-b">
      <ReqHead m={m} now={now} />
      {m.need.length ? (
        <div className="tb-notice-cards">
          {m.need.map((r) => (
            <article key={r.id} className="tb-notice-card">
              <header>
                <b>{storeShort(r.storeName)}</b>
                <span className="kd">{r.kind}</span>
                <span className={`w ${late(r, now) ? 'is-late' : ''}`}>{waitLabel(r.createdAt, now)}</span>
              </header>
              <p className="q">{r.body}</p>
              <p className="u">{r.userName} · {dt(r.createdAt)}</p>
              <ReqForm r={r} ra={ra} rows={3} />
            </article>
          ))}
        </div>
      ) : (
        <p className="tb-empty">새로 들어온 요청에 모두 답했어요</p>
      )}
      {rest.length ? (
        <>
          <h3 className="tb-h3 tb-notice-rest-h">처리 중 {m.doing.length} · 끝남 {m.done.length}</h3>
          <ul className="tb-notice-rest">
            {rest.map((r) => (
              <li key={r.id} className={open === r.id ? 'is-open' : ''}>
                <button type="button" aria-expanded={open === r.id} onClick={() => setOpen((v) => (v === r.id ? null : r.id))}>
                  <Lv tone={GRP[grpOf(r)][1]}>{GRP[grpOf(r)][0]}</Lv>
                  <b>{storeShort(r.storeName)}</b>
                  <span className="kd">{r.kind}</span>
                  <span className="b">{r.body}</span>
                  <span className="w">{tail(r, now)}</span>
                </button>
                {open === r.id ? (
                  <div className="x">
                    {r.answer ? (
                      <div className="ans">
                        <p className="k">본사 답변 · {dt(r.answeredAt)}</p>
                        <p className="t">{r.answer}</p>
                      </div>
                    ) : null}
                    <ReqForm r={r} ra={ra} rows={2} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </TbPanel>
  );
}

/* ---------- C 상태 판 ---------- */
function Board({ m, ra, now }: { m: ReqM; ra: RA; now: number }) {
  const [cur, setCur] = useState<Req | null>(null);
  const cols: [Grp, Req[]][] = [
    ['need', m.need],
    ['doing', m.doing],
    ['done', m.done],
  ];
  const live = cur ? m.ordered.find((r) => r.id === cur.id) ?? cur : null;
  return (
    <TbPanel className="tb-notice-rq is-c">
      <ReqHead m={m} now={now} />
      <div className="tb-notice-kb">
        {cols.map(([g, rs]) => (
          <section key={g} className={`col is-${g}`} aria-label={GRP[g][0]}>
            <h3>
              {GRP[g][0]}
              <span>{rs.length}</span>
            </h3>
            {rs.length ? (
              rs.map((r) => (
                <button key={r.id} type="button" className="c" onClick={() => setCur(r)}>
                  <span className="t">
                    <b>{storeShort(r.storeName)}</b>
                    <span className={`w ${late(r, now) ? 'is-late' : ''}`}>{tail(r, now)}</span>
                  </span>
                  <span className="kd">{r.kind}</span>
                  <span className="b">{r.body}</span>
                  {r.answer ? <span className="a">본사 · {r.answer}</span> : null}
                </button>
              ))
            ) : (
              <p className="none">{g === 'need' ? '답이 필요한 요청이 없어요' : '없어요'}</p>
            )}
          </section>
        ))}
      </div>
      {live ? (
        <NoticeDialog
          title={storeShort(live.storeName)}
          note={`${live.userName} · ${live.kind} · ${GRP[grpOf(live)][0]}`}
          onClose={() => setCur(null)}
          persist={!!ra.drafts[live.id]}
        >
          <ReqPane r={live} all={m.ordered} ra={ra} now={now} head={false} after={(ok) => ok && setCur(null)} />
        </NoticeDialog>
      ) : null}
    </TbPanel>
  );
}

/* ---------- 요청 흐름 ---------- */
function Flow({ m, now }: { m: ReqM; now: number }) {
  const max = Math.max(1, ...m.kindRows.map((k) => k.all));
  const top = m.kindRows.slice().sort((a, b) => b.all - a.all)[0];
  return (
    <TbPanel title="요청 흐름" note={`받은 요청 ${m.ordered.length}건 · 종류별로 무엇이 많이 오나`}>
      <div className="tb-notice-flow">
        <dl className="tb-kv">
          <div>
            <dt>처리 중</dt>
            <dd>{m.doing.length}건</dd>
          </div>
          <div>
            <dt>이번 주 끝낸 요청</dt>
            <dd>{m.weekDone}건</dd>
          </div>
          <div>
            <dt>첫 답변까지 평균</dt>
            <dd>{hLabel(m.firstH)}</dd>
          </div>
          <div>
            <dt>가장 많이 온 종류</dt>
            <dd>{top ? <><span>{top.all}건</span>{top.k}</> : '—'}</dd>
          </div>
        </dl>
        <div className="kinds">
          <ul>
            {m.kindRows.map((k) => (
              <li key={k.k}>
                <span className="n">{k.k}</span>
                <span className="bar" role="img" aria-label={`${k.k} 답 필요 ${k.need}건, 처리 중 ${k.doing}건, 끝남 ${k.done}건`}>
                  {k.need ? <i className="is-need" style={{ width: `${(k.need / max) * 100}%` }} /> : null}
                  {k.doing ? <i className="is-doing" style={{ width: `${(k.doing / max) * 100}%` }} /> : null}
                  {k.done ? <i className="is-done" style={{ width: `${(k.done / max) * 100}%` }} /> : null}
                </span>
                <span className="v">{k.need ? <em>답 필요 {k.need}</em> : null}{k.all}건</span>
              </li>
            ))}
          </ul>
          <p className="tb-legend">
            <span><i className="tb-sw tb-notice-sw-need" />답 필요</span>
            <span><i className="tb-sw tb-notice-sw-doing" />처리 중</span>
            <span><i className="tb-sw tb-notice-sw-done" />끝남</span>
          </p>
        </div>
      </div>
      <p className="tb-foot">기다린 시간은 점주가 보낸 때부터 세요. 하루가 넘은 요청은 주황으로 보여요.{m.oldest ? ` 지금 가장 오래 기다린 요청은 ${storeShort(m.oldest.storeName)} ${m.oldest.kind}(${waitLabel(m.oldest.createdAt, now)})예요.` : ''}</p>
    </TbPanel>
  );
}

export function ReqN({ reqs, ra }: { reqs: Req[]; ra: RA }) {
  const v = useOption('notice_req');
  const now = Date.now();
  const m = reqModel(reqs, now);
  if (!reqs.length)
    return (
      <TbPanel title="점주 요청">
        <div className="tb-notice-none">
          <p>점주 요청이 아직 없어요. 점주 앱 요청 탭에서 요청을 보내면 여기에 쌓이고, 답이 필요한 것부터 보여요.</p>
        </div>
      </TbPanel>
    );
  return (
    <>
      {v === 'b' ? <Cards m={m} ra={ra} now={now} /> : v === 'c' ? <Board m={m} ra={ra} now={now} /> : <Inbox m={m} ra={ra} now={now} />}
      <Flow m={m} now={now} />
    </>
  );
}
