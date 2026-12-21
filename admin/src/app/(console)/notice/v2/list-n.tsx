'use client';

import { useState } from 'react';
import { Icon, TbPanel } from '@the-besir/ui';
import { useOption } from '@/design/options';
import { md, type Detail } from '../notice-lib';
import { boardModel, dLabel, kindShort, type ListM, type Mark, type NItem } from './model';
import { Lv, Meter, type NewKind } from './parts-n';

/* =====================================================================
 * 공지 · 협의 탭 (?tab=list)
 *   ① 윗부분 왼쪽: 점주 답을 기다리는 공지 · 동의서 수(큰 숫자) · 공지를 안 본 매장 · 동의서 · 협의 · 점주 요청
 *      윗부분 오른쪽(선택지 notice_todo): A 챙길 일 · B 응답 막대 · C 매장 판
 *   ② 보낸 공지 · 협의 · 동의서: 달별로 묶은 줄. 줄마다 응답 막대 · 상태. 누르면 매장별 응답(팝업)
 * ===================================================================== */

export interface ListActs {
  canWrite: boolean;
  onOpen: (id: string, focus?: 'result') => void;
  onRemind: (id: string) => void;
  reminded: Record<string, boolean>;
  onReq: () => void;
  onNew: (k: NewKind) => void;
}

/* ---------- 윗부분 왼쪽 ---------- */
function ListK({ m, reqNeed, a }: { m: ListM; reqNeed: number; a: ListActs }) {
  const n = m.todo.length;
  return (
    <div className="tb-hero-k tb-notice-k">
      <p className="tb-hero-l">점주 답을 기다리는 공지 · 동의서</p>
      <p className="tb-hero-v">
        {n}
        <span className="tb-u">건</span>
      </p>
      <p className="tb-hero-d">
        {m.risk ? <Lv tone="risk">급한 일 {m.risk}건</Lv> : m.soon ? <Lv tone="warn">마감 3일 안 {m.soon}건</Lv> : null}
        <span>{n ? `진행 중 ${m.live.length}건 중` : '진행 중인 것은 모두 답을 받았어요'}</span>
      </p>
      <dl className="tb-kv">
        <div>
          <dt>공지를 안 본 매장</dt>
          <dd>
            <span>공지 · 협의 {m.todo.filter((x) => x.n.type !== 'CONSENT').length}건</span>
            {m.unreadStores}
            {m.readKnown ? '곳' : '번'}
          </dd>
        </div>
        <div>
          <dt>동의서 서명 대기</dt>
          <dd>
            <span>{m.consShort ? `기준 미달 ${m.consShort}건` : `${m.cons}건`}</span>
            {m.consWait}곳
          </dd>
        </div>
        <div>
          <dt>필수품목 협의</dt>
          <dd>
            <span>의견 {m.negOps}건</span>진행 중 {m.neg}건
          </dd>
        </div>
        <div>
          <dt>점주 요청</dt>
          <dd>
            <button type="button" className="tb-link" onClick={a.onReq}>
              답 기다림 {reqNeed}건
            </button>
          </dd>
        </div>
      </dl>
      <p className="tb-foot tb-notice-k-f">다시 알리기는 아직 확인 · 서명하지 않은 매장에만 점주 앱 알림을 한 번 더 보내요.</p>
    </div>
  );
}

/** 할 일 버튼 하나 */
function ActBtn({ x, a, pri }: { x: NItem; a: ListActs; pri?: boolean }) {
  if (!x.act) return null;
  const sent = a.reminded[x.n.id];
  if (x.act === 'remind') {
    if (!a.canWrite) return <button type="button" className="tb-btn" onClick={() => a.onOpen(x.n.id)}>열기</button>;
    return (
      <button type="button" className="tb-btn" disabled={sent} onClick={() => a.onRemind(x.n.id)}>
        {sent ? '방금 알렸어요' : x.actLabel}
      </button>
    );
  }
  return (
    <button type="button" className={`tb-btn ${pri && x.act === 'result' ? 'tb-btn-pri' : ''}`} onClick={() => a.onOpen(x.n.id, x.act === 'result' ? 'result' : undefined)}>
      {x.actLabel}
    </button>
  );
}

const resp = (x: NItem) => (x.bar.need != null ? `가맹점 ${x.bar.done}/${x.bar.total}곳` : `${x.verb} ${x.done}/${x.total}곳`);

/* ---------- 윗부분 오른쪽 A: 챙길 일 ---------- */
function Todo({ m, a }: { m: ListM; a: ListActs }) {
  const [all, setAll] = useState(false);
  const L = all ? m.todo : m.todo.slice(0, 5);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>챙길 일</h2>
        <p>{m.todo.length ? `${m.todo.length}건 · 급한 것과 마감 가까운 순` : '없어요'}</p>
      </header>
      {L.length ? (
        <ul className="tb-notice-todo">
          {L.map((x) => (
            <li key={x.n.id}>
              <Lv tone={x.tone}>{x.stage}</Lv>
              <div className="m">
                <button type="button" className="t" onClick={() => a.onOpen(x.n.id)}>
                  {x.n.title}
                </button>
                <p className="d">
                  <span className="k">{x.kind}</span>
                  {x.say}
                </p>
              </div>
              <div className="p">
                <p>
                  <span>{resp(x)}</span>
                  {x.left != null ? <span className={x.left <= 3 ? 'tb-notice-soon' : ''}>{dLabel(x.left)}</span> : null}
                </p>
                <Meter done={x.bar.done} no={x.bar.no} total={x.bar.total} need={x.bar.need} />
              </div>
              <ActBtn x={x} a={a} pri />
            </li>
          ))}
        </ul>
      ) : (
        <TodoEmpty a={a} />
      )}
      {m.todo.length > 5 ? (
        <button type="button" className="tb-notice-more" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? '접기' : `${m.todo.length - 5}건 더 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
    </div>
  );
}
function TodoEmpty({ a }: { a: ListActs }) {
  return (
    <div className="tb-notice-none">
      <p>진행 중인 공지 · 협의 · 동의서는 모두 답을 받았어요.</p>
      {a.canWrite ? (
        <button type="button" className="tb-btn" onClick={() => a.onNew('GENERAL')}>
          공지 쓰기
        </button>
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 응답 막대 ---------- */
function Bars({ m, a }: { m: ListM; a: ListActs }) {
  const L = m.todo;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>응답 현황</h2>
        <p>{L.length ? `진행 중 ${L.length}건 · 막대 하나 = 받는 매장 전체` : '없어요'}</p>
      </header>
      {L.length ? (
        <>
          <ul className="tb-notice-bars">
            {L.map((x) => (
              <li key={x.n.id}>
                <button type="button" className="h" onClick={() => a.onOpen(x.n.id)}>
                  <span className="k">{x.kind}</span>
                  <span className="t">{x.n.title}</span>
                  <span className="v">
                    {resp(x)}
                    {x.left != null ? <em className={x.left <= 3 ? 'tb-notice-soon' : ''}>{dLabel(x.left)}</em> : null}
                  </span>
                </button>
                <Meter done={x.bar.done} no={x.bar.no} total={x.bar.total} need={x.bar.need} size="l" />
                <p className="s">
                  <Lv tone={x.tone}>{x.stage}</Lv>
                  {x.say}
                </p>
              </li>
            ))}
          </ul>
          <p className="tb-legend tb-notice-key">
            <span><i className="tb-sw tb-notice-sw-d" />답함</span>
            <span><i className="tb-sw tb-notice-sw-x" />동의하지 않음</span>
            <span><i className="tb-sw tb-notice-sw-w" />아직</span>
            <span><i className="tb-notice-sw-k" />동의 기준 (광고 50% · 판촉 70%)</span>
          </p>
        </>
      ) : (
        <TodoEmpty a={a} />
      )}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 매장 판 (매장 × 진행 중인 것) ---------- */
const MK: Record<Mark, string> = { ok: '답함', no: '동의하지 않음', wait: '아직', off: '대상 아님' };
function Board({ m, details, a }: { m: ListM; details: Record<string, Detail>; a: ListActs }) {
  const B = boardModel(m.todo, details);
  const cols = `minmax(96px, 136px) repeat(${B.cols.length}, minmax(40px, 1fr)) 56px`;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장 판</h2>
        <p>{B.cols.length ? '진행 중인 것마다 매장이 답했는지 · 안 한 것이 많은 매장부터' : '없어요'}</p>
      </header>
      {B.cols.length ? (
        <>
          <div className="tb-notice-board" role="table" aria-label="매장별 응답">
            <div className="r is-h" role="row" style={{ gridTemplateColumns: cols }}>
              <span role="columnheader">매장</span>
              {B.cols.map((x) => (
                <button key={x.n.id} type="button" role="columnheader" title={x.n.title} onClick={() => a.onOpen(x.n.id)}>
                  {kindShort(x.n)}
                  <em>{md(x.n.createdAt.slice(0, 10))}</em>
                </button>
              ))}
              <span role="columnheader" className="w">아직</span>
            </div>
            {B.rows.map((r) => (
              <div key={r.id} className="r" role="row" style={{ gridTemplateColumns: cols }}>
                <span role="rowheader" className="n">{r.name}</span>
                {r.marks.map((k, i) => (
                  <span key={i} role="cell" className={`c is-${k}`} aria-label={MK[k]} title={`${r.name} · ${B.cols[i].n.title} · ${MK[k]}`}>
                    <i aria-hidden="true" />
                  </span>
                ))}
                <span role="cell" className={`w ${r.wait >= 3 ? 'is-many' : ''}`}>{r.wait ? `${r.wait}건` : '—'}</span>
              </div>
            ))}
          </div>
          <p className="tb-legend tb-notice-key">
            <span><i className="tb-notice-mk is-ok" />답함 (확인 · 서명)</span>
            <span><i className="tb-notice-mk is-no" />동의하지 않음</span>
            <span><i className="tb-notice-mk is-wait" />아직</span>
            <span><i className="tb-notice-mk is-off" />대상 아님</span>
          </p>
        </>
      ) : m.todo.length ? (
        <p className="tb-empty">매장별 응답을 불러오는 중이에요</p>
      ) : (
        <TodoEmpty a={a} />
      )}
    </div>
  );
}

/* ---------- 보낸 공지 · 협의 · 동의서 ---------- */
type St = 'all' | 'live' | 'end' | 'void';
type Ty = 'all' | 'GENERAL' | 'NEGOTIATION' | 'CONSENT';
function Record_({ m, a }: { m: ListM; a: ListActs }) {
  const [st, setSt] = useState<St>('all');
  const [ty, setTy] = useState<Ty>('all');
  const [more, setMore] = useState(false);
  const stOf = (x: NItem): St => (x.n.status === 'void' ? 'void' : x.n.status === 'active' ? 'live' : 'end');
  const byTy = m.items.filter((x) => ty === 'all' || x.n.type === ty);
  const L = byTy.filter((x) => st === 'all' || stOf(x) === st).sort((p, q) => q.n.createdAt.localeCompare(p.n.createdAt));
  const shown = more ? L : L.slice(0, 10);
  const cnt = (k: St) => byTy.filter((x) => k === 'all' || stOf(x) === k).length;
  const sts: [St, string][] = [
    ['all', '전체'],
    ['live', '진행 중'],
    ['end', '끝남'],
    ['void', '무효'],
  ];
  const tys: [Ty, string][] = [
    ['all', '모든 종류'],
    ['GENERAL', '공지'],
    ['NEGOTIATION', '필수품목 협의'],
    ['CONSENT', '동의서'],
  ];
  // 달별로 묶는다
  const groups: [string, NItem[]][] = [];
  for (const x of shown) {
    const k = x.n.createdAt.slice(0, 7);
    const g = groups.find((v) => v[0] === k);
    if (g) g[1].push(x);
    else groups.push([k, [x]]);
  }
  return (
    <TbPanel title="보낸 공지 · 협의 · 동의서" note={`${m.items.length}건 · 최근 보낸 순 · 줄을 누르면 매장별 응답`}>
      <div className="tb-notice-ctl">
        <div className="tb-chips" role="group" aria-label="상태로 거르기">
          {sts.map(([k, l]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={st === k} onClick={() => setSt(k)}>
              {l} {cnt(k)}
            </button>
          ))}
        </div>
        <div className="tb-chips" role="group" aria-label="종류로 거르기">
          {tys.map(([k, l]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={ty === k} onClick={() => setTy(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {groups.length ? (
        <div className="tb-notice-rec">
          {groups.map(([ym, xs]) => (
            <section key={ym}>
              <h3 className="tb-notice-rec-m">
                {Number(ym.slice(5))}월<span>{xs.length}건</span>
              </h3>
              {xs.map((x) => (
                <button key={x.n.id} type="button" className={`tb-notice-rec-r ${x.n.status === 'void' ? 'is-void' : ''}`} onClick={() => a.onOpen(x.n.id)}>
                  <span className="dt">
                    {md(x.n.createdAt.slice(0, 10))}
                  </span>
                  <span className="m">
                    <span className="t">{x.n.title}</span>
                    <span className="s">
                      <span>{x.kind}</span>
                      <span>{x.n.allStores ? '전체 매장' : `${x.total}곳`}</span>
                      {x.n.endsAt && x.n.type !== 'GENERAL' ? <span>{x.n.type === 'NEGOTIATION' ? '협의 마감' : '동의 마감'} {md(x.n.endsAt)}</span> : null}
                      {x.n.type === 'NEGOTIATION' ? <span>의견 {x.n.opinions}건</span> : null}
                    </span>
                  </span>
                  <span className="p">
                    <Meter done={x.bar.done} no={x.bar.no} total={x.bar.total} need={x.bar.need} />
                    <span className="v">{resp(x)}</span>
                  </span>
                  <span className="st">
                    <Lv tone={x.tone}>{x.stage}</Lv>
                  </span>
                </button>
              ))}
            </section>
          ))}
        </div>
      ) : (
        <p className="tb-empty">해당하는 것이 없어요</p>
      )}
      {L.length > 10 ? (
        <button type="button" className={`tb-more ${more ? 'is-open' : ''}`} aria-expanded={more} onClick={() => setMore((v) => !v)}>
          {more ? '접기' : `${L.length - 10}건 더 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
    </TbPanel>
  );
}

export function ListN({ m, details, reqNeed, a }: { m: ListM; details: Record<string, Detail>; reqNeed: number; a: ListActs }) {
  const v = useOption('notice_todo');
  if (!m.items.length)
    return (
      <TbPanel className="tb-hero">
        <div className="tb-hero-k tb-notice-k">
          <p className="tb-hero-l">점주 답을 기다리는 공지 · 동의서</p>
          <p className="tb-hero-v">
            0<span className="tb-u">건</span>
          </p>
          <p className="tb-hero-d">
            <span>아직 보낸 공지가 없어요</span>
          </p>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>챙길 일</h2>
          </header>
          <div className="tb-notice-none">
            <p>공지를 보내면 매장마다 확인했는지 여기서 챙겨요. 공급가를 바꿀 때는 필수품목 협의, 비용을 나누는 행사는 동의서로 보내요.</p>
            {a.canWrite ? (
              <button type="button" className="tb-btn tb-btn-pri" onClick={() => a.onNew('GENERAL')}>
                공지 쓰기
              </button>
            ) : null}
          </div>
        </div>
      </TbPanel>
    );
  return (
    <>
      <TbPanel className={`tb-hero tb-notice-hero is-${v}`}>
        <ListK m={m} reqNeed={reqNeed} a={a} />
        {v === 'b' ? <Bars m={m} a={a} /> : v === 'c' ? <Board m={m} details={details} a={a} /> : <Todo m={m} a={a} />}
      </TbPanel>
      <Record_ m={m} a={a} />
    </>
  );
}
