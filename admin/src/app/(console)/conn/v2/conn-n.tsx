'use client';

import './conn-n.css';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { CONN_KINDS } from '@the-besir/shared';
import { Icon, SkKpis, SkTable, SkWrap, TbPanel, TbSelect, TbTag, toast, type TbOption } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { OpenubLogin, useOperator } from '@/components/openub-login';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { ConnDelete, ConnFormN } from './dialog-n';
import {
  GROUPS,
  KIND_USE,
  LV_NAME,
  LV_TONE,
  SHORTCUTS,
  TOKEN_HREF,
  agoText,
  bySeverity,
  configText,
  groupOf,
  hostOf,
  kindLabel,
  kindOrder,
  known,
  lvOf,
  model,
  secretOf,
  statusLabel,
  tokenOnly,
  whereOf,
  type Conn,
  type Form,
  type Lv,
  type M,
  type Store,
} from './model';

/* =====================================================================
 * 연동 2차: "끊긴 연결이 있나, 어디를 고치면 되나"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 끊긴 연결 수(큰 숫자) · 상태 막대 · 전체 · 연결됨 · 마지막 확인 · 오래 끊긴 계정
 *      윗부분 오른쪽(선택지 conn_top): A 다시 연결할 계정 · B 서비스 판 · C 매장 판
 *   ② 모든 계정(선택지 conn_list): A 서비스별 · B 매장별 · C 상태순 한 목록. 상태 · 서비스 · 찾기로 거른다
 *   ③ 바로가기 (자주 여는 관리 사이트)
 *   팝업: 계정 추가 · 수정, 지우기 확인. 저장 · 지우기 · 받기는 옛 화면과 같은 API 를 쓴다
 * 매출 › POS 연동의 "연동 메뉴" 버튼이 여기로 온다.
 * ===================================================================== */

type Filt = 'all' | 'need' | 'ok';
type Ctx = {
  canWrite: boolean;
  /** 운영사(더비서) 계정: 오픈업 계정은 운영사만 넣는다 */
  op: boolean;
  edit: (c: Conn) => void;
  add: (kind?: string) => void;
  del: (c: Conn) => void;
  collect: (c: Conn) => void;
};

function Lvl({ c }: { c: Conn }) {
  const lv = lvOf(c);
  return <span className={`tb-lv is-${LV_TONE[lv]}`}>{statusLabel(c.status)}</span>;
}

/* ---------- 줄마다 할 수 있는 일: 받기 · 로그인 · 수정 · 지우기 ---------- */
function Acts({ c, x }: { c: Conn; x: Ctx }) {
  if (!x.canWrite || !known(c.kind)) return null;
  const pull = ['okpos', 'kiwoom_pos', 'jette'].includes(c.kind) && c.hasPassword;
  return (
    <span className="tb-conn-acts">
      {pull ? (
        <button type="button" className="tb-btn is-s" onClick={() => x.collect(c)}>
          {c.kind === 'jette' ? '발주 받기' : '어제 매출 받기'}
        </button>
      ) : null}
      {c.kind === 'openub' && c.username ? <OpenubLogin label="로그인" className="tb-btn is-s" /> : null}
      <button type="button" className="tb-btn is-s" onClick={() => x.edit(c)}>
        수정
      </button>
      {/* 검토 메모 (2026-12-19): 지우기는 삭제 버튼과 같은 위계 → 빨강 글자 + 휴지통 */}
      <button type="button" className="tb-btn is-s tb-conn-del" onClick={() => x.del(c)}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8.5h6l.5-8.5M7 7v4M9 7v4"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        지우기
      </button>
    </span>
  );
}

/* ---------- 고치는 버튼 하나: 토큰 계정은 마케팅 › 계정 · 로그인으로, 그 밖에는 수정 팝업 ---------- */
function Fix({ c, x }: { c: Conn; x: Ctx }) {
  if (tokenOnly(c)) {
    return (
      <Link className="tb-btn" href={TOKEN_HREF}>
        토큰 바꾸기
      </Link>
    );
  }
  if (!x.canWrite || !known(c.kind)) return null;
  return (
    <button type="button" className="tb-btn" onClick={() => x.edit(c)}>
      {lvOf(c) === 'bad' ? '다시 넣기' : '확인'}
    </button>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function ConnK({ m }: { m: M }) {
  const parts: [Lv, number][] = (['bad', 'wait', 'ok'] as Lv[]).map((k) => [k, m.cnt[k]]);
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">끊긴 연결</p>
      <p className="tb-hero-v">
        {m.cnt.bad}
        <span className="tb-u">개</span>
      </p>
      <p className="tb-hero-d">
        {m.cnt.bad ? <TbTag tone="warn">다시 연결이 필요해요</TbTag> : <TbTag tone="info">모두 연결돼 있어요</TbTag>}
        <span>수집할 때마다 로그인을 확인해요</span>
      </p>
      {m.rows.length ? (
        <>
          <div className="tb-lvbar" role="img" aria-label={parts.map(([k, v]) => `${LV_NAME[k]} ${v}개`).join(', ')}>
            {parts.map(([k, v]) => (v ? <i key={k} className={`is-${LV_TONE[k]}`} style={{ flexGrow: v }} /> : null))}
          </div>
          <p className="tb-lvbar-l">
            {parts.map(([k, v]) => (
              <span key={k}>
                <i className={`is-${LV_TONE[k]}`} />
                {LV_NAME[k]} {v}
              </span>
            ))}
          </p>
        </>
      ) : null}
      <dl className="tb-kv">
        <div>
          <dt>저장된 계정</dt>
          <dd>
            <span>본사 {m.hq} · 매장 {m.store}</span>
            {m.rows.length}개
          </dd>
        </div>
        <div>
          <dt>연결됨</dt>
          <dd>{m.cnt.ok}개</dd>
        </div>
        <div>
          <dt>마지막 확인</dt>
          <dd>
            {m.last ? (
              <>
                <span>{kindLabel(m.last.kind)}</span>
                {agoText(m.last.checkedAt)}
              </>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>가장 오래 끊긴 계정</dt>
          <dd>
            {m.oldestBad ? (
              <>
                <span>{whereOf(m.oldestBad)}</span>
                {agoText(m.oldestBad.checkedAt)}
              </>
            ) : (
              '없음'
            )}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 다시 연결할 계정 ---------- */
function TopTodo({ m, x, more }: { m: M; x: Ctx; more: () => void }) {
  const L = m.need.slice(0, 5);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>다시 연결할 계정</h2>
        <p>{m.need.length ? `${m.need.length}개 · 끊긴 것부터, 매출 · 발주 연결 먼저` : '없어요'}</p>
      </header>
      {L.length ? (
        <ul className="tb-conn-todo">
          {L.map((c) => (
            <li key={c.id}>
              <Lvl c={c} />
              <div>
                <p className="t">
                  {whereOf(c)} · {kindLabel(c.kind)}
                  <span>{c.username ?? '아이디 없음'}</span>
                </p>
                <p className="d">
                  {c.message ?? statusLabel(c.status)} · <span className="tb-nw">{agoText(c.checkedAt)} 확인</span>
                </p>
              </div>
              <Fix c={c} x={x} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">{m.rows.length ? '모든 계정이 로그인돼 있어요' : '아직 저장된 계정이 없어요'}</p>
      )}
      {m.need.length > L.length ? (
        <p className="tb-foot">
          나머지 {m.need.length - L.length}개는{' '}
          <button type="button" className="tb-link" onClick={more}>
            아래 목록에서 보기
          </button>
        </p>
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 서비스 판 (서비스마다 작은 칸, 끊긴 것 있는 서비스부터) ---------- */
function TopBoard({ m, pick }: { m: M; pick: (kind: string) => void }) {
  const kinds = [...new Set(m.rows.map((c) => c.kind))];
  const by = (k: string) => m.rows.filter((c) => c.kind === k).sort(bySeverity);
  const bad = (k: string) => by(k).filter((c) => lvOf(c) === 'bad').length;
  const wait = (k: string) => by(k).filter((c) => lvOf(c) === 'wait').length;
  kinds.sort((a, b) => bad(b) - bad(a) || wait(b) - wait(a) || kindOrder(a) - kindOrder(b));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>서비스 판</h2>
        <p>끊긴 것 있는 서비스부터 · 누르면 아래 목록이 그 서비스만</p>
      </header>
      <div className="tb-conn-board">
        {kinds.map((k) => {
          const L = by(k);
          const b = bad(k);
          const w = wait(k);
          const ok = L.length - b - w;
          const tone = b ? 'risk' : w ? 'warn' : 'ok';
          const who = L.filter((c) => lvOf(c) !== 'ok').map(whereOf);
          return (
            <button key={k} type="button" className={`tb-conn-bc is-${tone}`} onClick={() => pick(k)}>
              <span className="n">{kindLabel(k)}</span>
              <span className="s">
                연결 {ok} / {L.length}
                <span className={`tb-lv is-${tone}`}>{b ? `끊김 ${b}` : w ? `확인 전 ${w}` : '정상'}</span>
              </span>
              <span className="pt" aria-hidden="true">
                {L.map((c) => (
                  <i key={c.id} className={`is-${LV_TONE[lvOf(c)]}`} />
                ))}
              </span>
              <span className="w">{who.length ? who.join(' · ') : L.length === 1 ? whereOf(L[0]) : `${L.length}개 모두 연결`}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 매장 판 (본사 · 매장 × 서비스 묶음) ---------- */
type Owner = { id: string; name: string };
function owners(rows: Conn[], stores: Store[]): Owner[] {
  const L: Owner[] = [{ id: 'hq', name: '본사' }, ...stores.map((s) => ({ id: s.id, name: storeShort(s.name) }))];
  for (const c of rows) if (!L.some((o) => o.id === c.scope)) L.push({ id: c.scope, name: whereOf(c) });
  return L;
}
function TopStores({ m, stores, pick }: { m: M; stores: Store[]; pick: (name: string) => void }) {
  const O = owners(m.rows, stores);
  const empty = O.filter((o) => o.id !== 'hq' && !m.rows.some((c) => c.scope === o.id)).length;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>매장 판</h2>
        <p>칸 하나 = 계정 하나 · 누르면 아래 목록이 그 매장만</p>
      </header>
      <div className="tb-conn-sb" role="table" aria-label="본사 · 매장별 계정 상태">
        <div className="tb-conn-sb-r is-h" role="row">
          <span role="columnheader" />
          {GROUPS.map(([g, l]) => (
            <span key={g} role="columnheader">
              {l}
            </span>
          ))}
        </div>
        {O.map((o) => {
          const mine = m.rows.filter((c) => c.scope === o.id);
          const bad = mine.some((c) => lvOf(c) === 'bad');
          return (
            <button key={o.id} type="button" role="row" className={`tb-conn-sb-r ${bad ? 'is-bad' : ''}`} onClick={() => pick(o.name)} aria-label={`${o.name} 계정만 보기`}>
              <span role="rowheader" className="n">
                {o.name}
              </span>
              {GROUPS.map(([g]) => {
                const L = mine.filter((c) => groupOf(c.kind) === g).sort(bySeverity);
                return (
                  <span key={g} role="cell" className="c" title={L.map((c) => `${kindLabel(c.kind)} ${statusLabel(c.status)}`).join(', ') || '계정 없음'}>
                    {L.length ? L.map((c) => <i key={c.id} className={`is-${LV_TONE[lvOf(c)]}`} />) : <em />}
                  </span>
                );
              })}
            </button>
          );
        })}
      </div>
      <p className="tb-legend tb-conn-sb-k">
        <span>
          <i className="tb-sw tb-conn-k-risk" />
          끊김
        </span>
        <span>
          <i className="tb-sw tb-conn-k-warn" />
          확인 전
        </span>
        <span>
          <i className="tb-sw tb-conn-k-ok" />
          연결됨
        </span>
        <span>
          <i className="tb-sw tb-conn-k-none" />
          계정 없음{empty ? ` (계정이 하나도 없는 매장 ${empty}곳)` : ''}
        </span>
      </p>
    </div>
  );
}

/* ---------- 모든 계정: 한 줄 ---------- */
function Who({ c }: { c: Conn }) {
  const cfg = configText(c);
  return (
    <span role="cell" className="tb-conn-id">
      <span className="u">{c.username ?? '—'}</span>
      {cfg ? <span className="x" title={cfg}>{cfg}</span> : null}
    </span>
  );
}
function Secret({ c }: { c: Conn }) {
  const s = secretOf(c);
  return (
    <span role="cell" className={`tb-conn-pw ${s.off ? 'is-off' : ''}`}>
      {/* 좁은 화면에서는 머리 줄이 없어서 앞에 이름을 붙인다 */}
      {c.hasPassword && c.kind !== 'pos_api' ? <span className="p">비밀번호 </span> : !c.hasPassword && !c.hasToken ? <span className="p">비밀번호 </span> : null}
      {s.t}
    </span>
  );
}
function State({ c }: { c: Conn }) {
  // 연결됨은 이름표 없이 조용하게 (체크 표시 + 받은 내용 한 줄). 문제 있는 것만 이름표
  if (lvOf(c) === 'ok') {
    return (
      <span role="cell" className="tb-conn-st is-ok" aria-label={`연결됨 · ${c.message ?? ''}`}>
        <Icon name="check" size={16} />
        <span className="m">{c.message ?? '연결됨'}</span>
      </span>
    );
  }
  return (
    <span role="cell" className="tb-conn-st">
      <Lvl c={c} />
      {c.message ? <span className="m">{c.message}</span> : null}
    </span>
  );
}
function Row({ c, x, kind }: { c: Conn; x: Ctx; kind?: boolean }) {
  return (
    <div role="row" className={`tb-conn-r ${kind ? 'has-k' : ''} is-${LV_TONE[lvOf(c)]}`}>
      {kind ? (
        <span role="cell" className="tb-conn-k">
          <span className="k">{kindLabel(c.kind)}</span>
          <span className="w">{whereOf(c)}</span>
        </span>
      ) : (
        <span role="cell" className="tb-conn-w">
          {whereOf(c)}
        </span>
      )}
      <Who c={c} />
      <Secret c={c} />
      <State c={c} />
      <span role="cell" className="tb-conn-t">
        {agoText(c.checkedAt)}
        <span className="p"> 확인</span>
      </span>
      <span role="cell" className="tb-conn-a">
        <Acts c={c} x={x} />
      </span>
    </div>
  );
}
function Head({ kind }: { kind?: boolean }) {
  return (
    <div role="row" className={`tb-conn-th ${kind ? 'has-k' : ''}`}>
      <span role="columnheader">{kind ? '서비스 · 매장' : '매장'}</span>
      <span role="columnheader">아이디 · 추가 정보</span>
      <span role="columnheader">비밀번호</span>
      <span role="columnheader">상태</span>
      <span role="columnheader">마지막 확인</span>
      <span role="columnheader" />
    </div>
  );
}

/* ---------- 모든 계정 A: 서비스별 묶음 ---------- */
function ListByKind({ L, x }: { L: Conn[]; x: Ctx }) {
  const kinds = [...new Set(L.map((c) => c.kind))].sort((a, b) => kindOrder(a) - kindOrder(b));
  return (
    <div className="tb-conn-tbl" role="table" aria-label="서비스별 계정">
      <Head />
      {kinds.map((k) => {
        const R = L.filter((c) => c.kind === k).sort(bySeverity);
        const bad = R.filter((c) => lvOf(c) === 'bad').length;
        return (
          <div key={k} role="rowgroup" className="tb-conn-kb">
            <div role="row" className="tb-conn-kh">
              <span role="cell">
                <b>{kindLabel(k)}</b>
                <span className="c">{R.length}개</span>
                {bad ? <span className="tb-lv is-risk">끊김 {bad}</span> : null}
                <span className="u">{KIND_USE[k] ?? ''}</span>
              </span>
              {x.canWrite && known(k) && (k !== 'openub' || x.op) ? (
                <button type="button" className="tb-btn-text" onClick={() => x.add(k)}>
                  <span className="tb-conn-ic" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></span>
                  {kindLabel(k)} 계정 추가
                </button>
              ) : null}
            </div>
            {R.map((c) => (
              <Row key={c.id} c={c} x={x} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- 모든 계정 B: 매장별 한 줄 (서비스는 이름표로) ---------- */
function ListByStore({ L, stores, x, showEmpty }: { L: Conn[]; stores: Store[]; x: Ctx; showEmpty: boolean }) {
  const O = owners(L, showEmpty ? stores : []).filter((o) => showEmpty || L.some((c) => c.scope === o.id));
  return (
    <div className="tb-conn-ob" role="table" aria-label="매장별 계정">
      {O.map((o) => {
        const R = L.filter((c) => c.scope === o.id).sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind));
        const bad = R.filter((c) => lvOf(c) === 'bad').length;
        return (
          <div key={o.id} role="row" className="tb-conn-ob-r">
            <span role="rowheader" className="n">
              {o.name}
              <em>{R.length ? `${R.length}개${bad ? ` · 끊김 ${bad}` : ''}` : '계정 없음'}</em>
            </span>
            <span role="cell" className="L">
              {R.map((c) => {
                const lv = lvOf(c);
                const tip = `${kindLabel(c.kind)} · ${c.username ?? '아이디 없음'} · ${statusLabel(c.status)}${c.message ? ` · ${c.message}` : ''}`;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`tb-conn-pill is-${LV_TONE[lv]}`}
                    title={tip}
                    disabled={!x.canWrite || !known(c.kind)}
                    onClick={() => x.edit(c)}
                  >
                    <i />
                    {kindLabel(c.kind)}
                    {lv !== 'ok' ? <em>{statusLabel(c.status)}</em> : null}
                  </button>
                );
              })}
              {x.canWrite && o.id !== 'hq' && !R.length ? (
                <button type="button" className="tb-btn-text" onClick={() => x.add()}>
                  <span className="tb-conn-ic" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M8 3v10M3 8h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg></span>
                  계정 추가
                </button>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- 모든 계정 C: 상태순 한 목록 ---------- */
function ListFlat({ L, x }: { L: Conn[]; x: Ctx }) {
  const R = [...L].sort(bySeverity);
  return (
    <div className="tb-conn-tbl" role="table" aria-label="상태순 계정">
      <Head kind />
      {R.map((c) => (
        <Row key={c.id} c={c} x={x} kind />
      ))}
    </div>
  );
}

/* ---------- 모든 계정 패널 ---------- */
function AllList({
  m,
  stores,
  x,
  f,
  setF,
  svc,
  setSvc,
  q,
  setQ,
}: {
  m: M;
  stores: Store[];
  x: Ctx;
  f: Filt;
  setF: (f: Filt) => void;
  svc: string;
  setSvc: (s: string) => void;
  q: string;
  setQ: (q: string) => void;
}) {
  const v = useOption('conn_list');
  const kq = q.trim().toLowerCase();
  const L = m.rows.filter((c) => {
    const lv = lvOf(c);
    if (f === 'need' && lv === 'ok') return false;
    if (f === 'ok' && lv !== 'ok') return false;
    if (svc.startsWith('g:') ? groupOf(c.kind) !== svc.slice(2) : svc && c.kind !== svc) return false;
    if (kq && ![whereOf(c), c.username ?? '', kindLabel(c.kind)].some((s) => s.toLowerCase().includes(kq))) return false;
    return true;
  });
  const chips: [Filt, string, number][] = [
    ['all', '전체', m.rows.length],
    ['need', '확인 필요', m.cnt.bad + m.cnt.wait],
    ['ok', '연결됨', m.cnt.ok],
  ];
  const present = new Set(m.rows.map((c) => c.kind));
  const svcOpts: TbOption[] = [
    { value: '', label: '전체' },
    ...GROUPS.filter(([, , ks]) => ks.some((k) => present.has(k))).map(([g, l]) => ({ value: `g:${g}`, label: `${l} 전체` })),
    ...[...present].sort((a, b) => kindOrder(a) - kindOrder(b)).map((k) => ({ value: k, label: kindLabel(k), hint: GROUPS.find((g) => g[0] === groupOf(k))?.[1] })),
  ];
  const filtered = f !== 'all' || !!svc || !!kq;
  const note = v === 'b' ? '본사 · 매장마다 한 줄 · 이름표를 누르면 수정' : v === 'c' ? '끊긴 것 → 확인 전 → 연결됨' : '서비스마다 묶어서 · 끊긴 것부터';
  return (
    <TbPanel title="모든 계정" note={note}>
      <div className="tb-conn-ctl">
        <div className="tb-chips" role="group" aria-label="상태로 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
              {l} {n}
            </button>
          ))}
        </div>
        <TbSelect label="서비스" value={svc} options={svcOpts} onChange={setSvc} searchable />
        <label className="tb-conn-q">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <input className="tb-in" value={q} onChange={(e) => setQ(e.target.value)} placeholder="매장 · 아이디 찾기" aria-label="매장 · 아이디 찾기" />
        </label>
        {filtered ? (
          <button
            type="button"
            className="tb-btn-text"
            onClick={() => {
              setF('all');
              setSvc('');
              setQ('');
            }}
          >
            조건 지우기
          </button>
        ) : null}
        <span className="tb-conn-cnt">{L.length}개</span>
      </div>
      {!m.rows.length ? (
        <div className="tb-conn-none">
          <p>아직 저장된 계정이 없어요. POS · 물류 계정부터 넣어 주세요.</p>
          {x.canWrite ? (
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => x.add()}>
              계정 추가
            </button>
          ) : null}
        </div>
      ) : !L.length ? (
        <p className="tb-empty">조건에 맞는 계정이 없어요</p>
      ) : v === 'b' ? (
        <ListByStore L={L} stores={stores} x={x} showEmpty={!filtered} />
      ) : v === 'c' ? (
        <ListFlat L={L} x={x} />
      ) : (
        <ListByKind L={L} x={x} />
      )}
    </TbPanel>
  );
}

/* ---------- 바로가기 ---------- */
function Shortcuts() {
  return (
    <TbPanel title="바로가기" note="자주 여는 관리 사이트 · 새 창으로 열려요">
      <div className="tb-conn-lnk">
        {SHORTCUTS.map((g) => (
          <div key={g.group}>
            <h3 className="tb-h3">{g.group}</h3>
            <ul>
              {g.links.map(([label, href]) => (
                <li key={href}>
                  <a href={href} target="_blank" rel="noreferrer">
                    <span className="l">{label}</span>
                    <span className="h">{hostOf(href)}</span>
                    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                      <path d="M6 4h6v6M12 4l-7 7" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </TbPanel>
  );
}

function Plus() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function ConnN() {
  const { me } = useMe();
  const canWrite = me?.access.conn === 'WRITE';
  const op = useOperator();
  const top = useOption('conn_top');
  const risk = useOption('conn_risk');
  const pad = useOption('conn_pad');
  const [rows, setRows] = useState<Conn[] | null>(null);
  const [err, setErr] = useState('');
  const [stores, setStores] = useState<Store[]>([]);
  const [edit, setEdit] = useState<Form | null>(null);
  const [del, setDel] = useState<Conn | null>(null);
  const [f, setF] = useState<Filt>('all');
  const [svc, setSvc] = useState('');
  const [q, setQ] = useState('');

  const reload = useCallback(() => {
    setErr('');
    api<Conn[]>('connections')
      .then(setRows)
      .catch((e: Error) => {
        setErr(e.message);
        toast(e.message);
      });
  }, []);
  useEffect(reload, [reload]);
  useEffect(() => {
    api<Store[]>('stores')
      .then((s) => setStores(s.filter((x) => x.type !== 'PARTNER' && x.status !== 'CLOSED')))
      .catch(() => {});
  }, []);

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const toList = () => setTimeout(() => document.getElementById('tb-conn-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);

  // 수집 작업을 만든다. 처리기가 로그인해 받으면 상태가 '연결됨'으로 바뀐다
  // 오케이포스: 그 매장 어제 매출, 키움: 키움 매장 전체 어제 매출, 제때: 배송일 앞뒤 3일 발주
  const collect = async (c: Conn) => {
    const d = new Date(Date.now() + 9 * 3_600_000 - 86_400_000).toISOString().slice(0, 10);
    try {
      if (c.kind === 'jette') {
        await api('jette/collect', { body: {} });
        toast('제때 발주를 받는 중이에요. 잠시 뒤 새로고침해 상태를 확인해 주세요.');
        return;
      }
      await api('pos/collect', {
        body: c.kind === 'kiwoom_pos' && c.scope === 'hq' ? { date: d, vendor: 'kiwoom' } : { date: d, storeId: c.scope },
      });
      toast(`${c.storeName ? storeShort(c.storeName) : '키움 매장'} ${d} 매출을 받는 중이에요. 잠시 뒤 새로고침해 상태를 확인해 주세요.`);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const x: Ctx = {
    canWrite,
    op,
    edit: (c) => known(c.kind) && setEdit({ kind: c.kind, scope: c.scope, username: c.username ?? '', password: '', config: c.config ?? {}, isNew: false, prev: c }),
    add: (kind) => setEdit({ kind: kind && known(kind) ? kind : 'okpos', scope: kind && known(kind) && CONN_KINDS[kind].scope === 'hq' ? 'hq' : '', username: '', password: '', config: {}, isNew: true }),
    del: setDel,
    collect: (c) => void collect(c),
  };

  const m = useMemo(() => (rows ? model(rows) : null), [rows]);

  let body: ReactNode;
  if (err && !rows) {
    body = (
      <TbPanel>
        <div className="tb-conn-none">
          <p>연동 계정을 불러오지 못했어요. {err}</p>
          <button type="button" className="tb-btn" onClick={reload}>
            다시 불러오기
          </button>
        </div>
      </TbPanel>
    );
  } else if (!m) {
    body = (
      <SkWrap label="연동 계정을 불러오는 중" className="sk-page">
        <SkKpis n={3} />
        <SkTable rows={8} cols={5} />
      </SkWrap>
    );
  } else {
    body = (
      <>
        <TbPanel className={`tb-hero tb-conn-hero is-${top}`}>
          <ConnK m={m} />
          {top === 'b' ? (
            <TopBoard
              m={m}
              pick={(k) => {
                setSvc(k);
                setF('all');
                setQ('');
                toList();
              }}
            />
          ) : top === 'c' ? (
            <TopStores
              m={m}
              stores={stores}
              pick={(n) => {
                setQ(n);
                setSvc('');
                setF('all');
                toList();
              }}
            />
          ) : (
            <TopTodo
              m={m}
              x={x}
              more={() => {
                setF('need');
                setSvc('');
                setQ('');
                toList();
              }}
            />
          )}
        </TbPanel>
        <div id="tb-conn-list" className="tb-conn-anchor">
          <AllList m={m} stores={stores} x={x} f={f} setF={setF} svc={svc} setSvc={setSvc} q={q} setQ={setQ} />
        </div>
        <Shortcuts />
        <p className="tb-foot">
          비밀번호 · API 키는 암호화해 저장하고, 화면 · 기록 어디에도 다시 보여 주지 않아요. 바꿀 때만 새로 넣어 주세요. 인스타 · 스레드 토큰은{' '}
          <Link className="tb-link" href={TOKEN_HREF}>
            마케팅 › 계정 · 로그인
          </Link>
          에서 넣어요.
        </p>
      </>
    );
  }

  return (
    <>
      {acts && canWrite
        ? createPortal(
            <button type="button" className="tb-btn" onClick={() => x.add()}>
              <Plus />
              계정 추가
            </button>,
            acts,
          )
        : null}
      <div className="tb-stack tb-conn" data-risk={risk} data-pad={pad}>{body}</div>
      {edit ? (
        <ConnFormN
          form={edit}
          stores={stores}
          side={
            edit.prev ? (
              <>
                {['okpos', 'kiwoom_pos', 'jette'].includes(edit.prev.kind) && edit.prev.hasPassword ? (
                  <button type="button" className="tb-btn-text" onClick={() => edit.prev && x.collect(edit.prev)}>
                    <span className="tb-conn-ic" aria-hidden="true"><Icon name="download" size={16} /></span>
                    {edit.prev.kind === 'jette' ? '발주 받기' : '어제 매출 받기'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="tb-btn-text tb-conn-del"
                  onClick={() => {
                    const c = edit.prev;
                    setEdit(null);
                    if (c) setDel(c);
                  }}
                >
                  <span className="tb-conn-ic" aria-hidden="true"><Icon name="trash" size={16} /></span>
                  지우기
                </button>
              </>
            ) : null
          }
          onClose={() => setEdit(null)}
          onSaved={(c) => {
            setEdit(null);
            setRows((l) => {
              const list = l ?? [];
              const i = list.findIndex((y) => y.id === c.id || (y.kind === c.kind && y.scope === c.scope));
              if (i < 0) return [...list, c];
              const next = [...list];
              next[i] = { ...list[i], ...c };
              return next;
            });
          }}
        />
      ) : null}
      {del ? (
        <ConnDelete
          c={del}
          onClose={() => setDel(null)}
          onDone={(c) => {
            setDel(null);
            setRows((l) => (l ?? []).filter((y) => y.id !== c.id));
          }}
        />
      ) : null}
    </>
  );
}
