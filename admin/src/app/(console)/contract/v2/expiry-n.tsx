'use client';

import { useState } from 'react';
import Link from 'next/link';
import { TbPanel, TbTag } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import type { CStore } from '../contract-form';
import { daysBetween, type Contract, type TplKey } from '../doc';
import { NEED, WIN, WIN_KEYS, dday, dot, expiryModel, nameOf, stOf, type ExpM, type ExpRow, type Win } from './model';
import { Lv, StTag } from './parts';

/* =====================================================================
 * 계약서 2차 — 가맹계약 만료 현황 탭
 *   ① 윗부분 왼쪽: 갱신을 챙길 가맹점 수(만료 지남 + 180일 안) · 구간 막대 · 가장 가까운 만료
 *      윗부분 오른쪽: 선택지 contract_exp (A 구간 판 · B 앞으로 2년 줄 · C 할 일)
 *   ② 가맹점별 계약 기간: 남은 날 짧은 순. 기간 막대 · 남은 날 · 전자계약 · 매장 정보 · 갱신 계약서/계약서 작성
 * 구간은 가맹사업법 통지 기간(만료 180~90일 전)으로 나눈다. 계산은 옛 화면과 같이 매장의 계약 시작 · 만료일로.
 * ===================================================================== */

/** 1년 넘게 남으면 'N년 N개월', 아니면 D-N */
const left = (d: number) => {
  if (d <= 365) return dday(d);
  const y = Math.floor(d / 365);
  const mo = Math.floor((d % 365) / 30);
  return `${y}년${mo ? ` ${mo}개월` : ''} 남음`;
};
const short = (s: CStore) => storeShort(s.name);

/* ---------- 곧 만료되는 가맹점 줄 (가맹점 탭 · 이 탭 C 에서 같이 쓴다) ---------- */
export function RenewList({
  rows,
  onShow,
  onNew,
  compact,
}: {
  rows: ExpRow[];
  onShow: (c: Contract) => void;
  onNew: (tpl: TplKey, storeId?: string, renew?: boolean) => void;
  compact?: boolean;
}) {
  return (
    <ul className={`tb-contract-renew ${compact ? 'is-compact' : ''}`}>
      {rows.map((r) => {
        const w = WIN[r.win];
        const live = r.live;
        return (
          <li key={r.s.id}>
            <Lv tone={w.tone}>{w.name}</Lv>
            <div className="txt">
              <p className="w">
                {short(r.s)}
                {r.s.ownerName ? <em>{r.s.ownerName} 점주</em> : null}
              </p>
              <p className="t">
                {[
                  r.s.contractEnd ? `${dot(r.s.contractEnd)} 만료` : '',
                  live ? `${nameOf(live).doc} ${live.status === '작성중' ? '작성 중' : '서명 대기'}` : compact ? '' : w.note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <span className={`d is-${w.tone || 'off'}`}>{r.d == null ? '—' : dday(r.d)}</span>
            {live ? (
              <button type="button" className="tb-btn" onClick={() => onShow(live)}>
                계약서 보기
              </button>
            ) : (
              <button type="button" className="tb-btn" onClick={() => onNew('franchise', r.s.id, true)}>
                갱신 계약서
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function ExpK({ m }: { m: ExpM }) {
  const soon = m.cnt.w90 + m.cnt.w180;
  const rest = m.rows.length - m.need.length;
  const parts: [string, number, string][] = [
    ['만료 지남', m.cnt.past, 'is-risk'],
    ['180일 안', soon, 'is-warn'],
    ['그 뒤', rest, ''],
  ];
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">갱신을 챙길 가맹점</p>
      <p className="tb-hero-v">
        {m.need.length}
        <span className="tb-u">곳</span>
      </p>
      <p className="tb-hero-d">
        {m.cnt.past ? <Lv tone="risk">만료 지남 {m.cnt.past}곳</Lv> : soon ? <TbTag tone="warn">180일 안 {soon}곳</TbTag> : null}
        <span>{m.need.length ? (m.cnt.past ? `만료 180일 안 ${soon}곳` : '통지 기간을 놓치지 않게 챙겨요') : `${m.rows.length}곳 모두 180일 넘게 남았어요`}</span>
      </p>
      <div className="tb-lvbar" role="img" aria-label={parts.map(([l, n]) => `${l} ${n}곳`).join(', ')}>
        {parts.map(([l, n, k]) => (n ? <i key={l} className={k} style={{ flexGrow: n }} /> : null))}
      </div>
      <p className="tb-lvbar-l">
        {parts
          .filter(([, n]) => n)
          .map(([l, n, k]) => (
            <span key={l}>
              <i className={k} />
              {l} {n}
            </span>
          ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>가장 가까운 만료</dt>
          <dd>{m.next ? <><span>{short(m.next.s)}</span>{dday(m.next.d!)}</> : '—'}</dd>
        </div>
        <div>
          <dt>통지 기간 (만료 180~90일 전)</dt>
          <dd>{m.cnt.w180}곳</dd>
        </div>
        <div>
          <dt>서명 진행 중인 가맹계약</dt>
          <dd>{m.live}곳</dd>
        </div>
        <div>
          <dt>계약 시작 전 (오픈 준비)</dt>
          <dd>{m.prep.length}곳</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 구간 판 ---------- */
function Windows({ m }: { m: ExpM }) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>남은 기간</h2>
        <p>통지 기간(만료 180~90일 전)으로 나눴어요</p>
      </header>
      <ol className="tb-contract-win">
        {WIN_KEYS.map((k) => {
          const L = m.rows.filter((r) => r.win === k);
          const w = WIN[k];
          return (
            <li key={k} className={L.length && w.tone ? `is-${w.tone}` : ''}>
              <p className="h">
                {w.name}
                <b>{L.length}</b>
              </p>
              <p className="nt">{w.note}</p>
              {L.slice(0, 4).map((r) => (
                <p key={r.s.id} className="it">
                  <span>{short(r.s)}</span>
                  <em>{r.d == null ? '' : left(r.d)}</em>
                </p>
              ))}
              {L.length > 4 ? <p className="mo">외 {L.length - 4}곳</p> : null}
              {!L.length ? <p className="mo">없음</p> : null}
            </li>
          );
        })}
      </ol>
      {m.cnt.none ? <p className="tb-foot">계약 만료일이 없는 가맹점 {m.cnt.none}곳은 매장 정보에 날짜를 넣어 주세요.</p> : null}
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 앞으로 2년 줄 ---------- */
const SPAN = 730;
function Line({ m, td }: { m: ExpM; td: string }) {
  const past = m.rows.filter((r) => r.win === 'past');
  const on = m.rows.filter((r) => r.d != null && r.d >= 0 && r.d <= SPAN);
  const after = m.rows.filter((r) => r.d != null && r.d > SPAN);
  const pc = (d: number) => `${(d / SPAN) * 100}%`;
  // 눈금: 오늘부터 석 달마다 그 달 1일
  const ticks: { at: number; label: string }[] = [];
  const [y0, m0] = td.split('-').map(Number);
  for (let i = 1; i <= 24; i++) {
    const t = y0 * 12 + (m0 - 1) + i;
    const y = Math.floor(t / 12);
    const mo = (t % 12) + 1;
    if (mo % 3 !== 1) continue;
    const d = daysBetween(td, `${y}-${String(mo).padStart(2, '0')}-01`);
    if (d > SPAN) break;
    if (d < 45) continue; // '오늘' 글자와 겹치지 않게
    ticks.push({ at: d, label: mo === 1 ? `${y}년` : `${mo}월` });
  }
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>앞으로 2년</h2>
        <p>점 = 만료일 · 색 띠 = 지금 통지할 때</p>
      </header>
      <div className="tb-contract-line">
        <div className="gut">
          <p className="h">만료 지남</p>
          {past.length ? (
            past.map((r) => (
              <p key={r.s.id} className="it is-risk">
                {short(r.s)}
                <em>{dday(r.d!)}</em>
              </p>
            ))
          ) : (
            <p className="it">없음</p>
          )}
        </div>
        <div className="ax">
          <span className="band is-90" style={{ width: pc(90) }}>
            <em>90일 안</em>
          </span>
          <span className="band is-180" style={{ left: pc(90), width: pc(90) }}>
            <em>통지 기간</em>
          </span>
          {on.map((r, i) => (
            <span key={r.s.id} className={`lane ln-${i % 3} ${r.win === 'w90' || r.win === 'w180' ? 'is-warn' : ''}`} style={{ left: pc(r.d!) }}>
              <span className="lb">
                {short(r.s)}
                <em>{dday(r.d!)}</em>
              </span>
            </span>
          ))}
          <span className="base" />
          {ticks.map((t) => (
            <span key={t.at} className="tk" style={{ left: pc(t.at) }}>
              {t.label}
            </span>
          ))}
          <span className="tk is-now">오늘</span>
        </div>
        <div className="gut is-r">
          <p className="h">그 뒤</p>
          <p className="it">{after.length}곳</p>
        </div>
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 할 일 ---------- */
function ExpTodo({ m, onShow, onNew }: { m: ExpM; onShow: (c: Contract) => void; onNew: (tpl: TplKey, storeId?: string, renew?: boolean) => void }) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>할 일</h2>
        <p>{m.need.length ? `${m.need.length}곳 · 만료가 가까운 순` : '없어요'}</p>
      </header>
      {m.need.length ? (
        <RenewList rows={m.need} onShow={onShow} onNew={onNew} />
      ) : (
        <p className="tb-empty">만료 180일 안에 드는 가맹점이 없어요.</p>
      )}
    </div>
  );
}

/* ---------- 가맹점별 계약 기간 ---------- */
type Flt = 'all' | 'need' | 'rest';
function StoreRows({
  m,
  onShow,
  onNew,
  onInfo,
}: {
  m: ExpM;
  onShow: (c: Contract) => void;
  onNew: (tpl: TplKey, storeId?: string, renew?: boolean) => void;
  onInfo: (id: string) => void;
}) {
  const [f, setF] = useState<Flt>('all');
  const chips: [Flt, string, number][] = [
    ['all', '전체', m.rows.length],
    ['need', '챙길 곳', m.need.length],
    ['rest', '그 뒤', m.rows.length - m.need.length],
  ];
  const L = m.rows.filter((r) => (f === 'all' ? true : f === 'need' ? NEED.includes(r.win) : !NEED.includes(r.win)));
  return (
    <TbPanel title="가맹점별 계약 기간" note="만료가 가까운 순 · 막대 = 계약 기간 중 지난 몫">
      <div className="tb-rk-ctl">
        <div className="tb-chips" role="group" aria-label="구간으로 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
              {l} {n}
            </button>
          ))}
        </div>
      </div>
      {L.length ? (
        <div className="tb-contract-exp" role="table" aria-label="가맹점별 계약 기간">
          <div className="h" role="row">
            <span role="columnheader">가맹점</span>
            <span role="columnheader">계약 기간</span>
            <span role="columnheader">남은 날</span>
            <span role="columnheader">전자계약</span>
            <span role="columnheader" />
          </div>
          {L.map((r) => (
            <StoreRow key={r.s.id} r={r} onShow={onShow} onNew={onNew} onInfo={onInfo} />
          ))}
        </div>
      ) : (
        <p className="tb-empty">해당하는 가맹점이 없어요</p>
      )}
      <p className="tb-foot">본사는 만료 180~90일 전에 조건 변경 · 갱신 거절을 서면으로 알려야 해요. 만료 180일 안 매장은 미리 챙겨 주세요.</p>
      <p className="tb-foot tb-contract-foot2">
        가맹계약서 제6조: 계약기간 3년, 갱신 때 갱신가맹비 330만 원(부가세 포함). 계약일은{' '}
        <Link className="tb-link" href="/stores">
          매장
        </Link>{' '}
        메뉴에서 고쳐요.
      </p>
    </TbPanel>
  );
}
function StoreRow({
  r,
  onShow,
  onNew,
  onInfo,
}: {
  r: ExpRow;
  onShow: (c: Contract) => void;
  onNew: (tpl: TplKey, storeId?: string, renew?: boolean) => void;
  onInfo: (id: string) => void;
}) {
  const need = NEED.includes(r.win);
  const w = WIN[r.win];
  const tone: Record<Win, string> = { past: 'is-risk', w90: 'is-warn', w180: 'is-warn', y1: '', later: '', none: '' };
  return (
    <div className={`r ${need ? 'is-need' : ''}`} role="row">
      <span role="cell" className="n">
        {/* 이름을 눌러도 매장 정보로 간다 (좁은 화면에서는 '매장 정보' 버튼을 빼므로) */}
        <button type="button" className="nb" onClick={() => onInfo(r.s.id)} title="매장 정보 보기">
          {short(r.s)}
        </button>
        <em>{r.s.ownerName ? `${r.s.ownerName} 점주` : '점주 미입력'}</em>
      </span>
      <span role="cell" className="p">
        {!r.started ? (
          <span className="pre">계약 시작 전 · 오픈 준비</span>
        ) : r.pct != null ? (
          <span className={`bar ${tone[r.win]}`} aria-hidden="true">
            <i style={{ width: `${Math.round(r.pct * 100)}%` }} />
          </span>
        ) : null}
        <span className="dt">
          {r.s.contractStart || r.s.contractEnd ? `${dot(r.s.contractStart) || '—'} ~ ${dot(r.s.contractEnd) || '—'}` : '계약일 미입력'}
        </span>
      </span>
      <span role="cell" className="d">
        {r.d == null ? <span className="off">미입력</span> : need ? <Lv tone={w.tone}>{dday(r.d)}</Lv> : <span>{left(r.d)}</span>}
      </span>
      <span role="cell" className="c">
        {r.c ? (
          <button type="button" className="cb" onClick={() => onShow(r.c!)} title={r.c.title}>
            <StTag st={stOf(r.c)} />
            <span>{nameOf(r.c).doc}</span>
          </button>
        ) : (
          <span className="off">없음</span>
        )}
      </span>
      <span role="cell" className="a">
        <button type="button" className="tb-btn tb-btn-text" onClick={() => onInfo(r.s.id)}>
          매장 정보
        </button>
        <button type="button" className={need ? 'tb-btn' : 'tb-btn tb-btn-text'} onClick={() => onNew('franchise', r.s.id, need)}>
          {need ? '갱신 계약서' : '계약서 작성'}
        </button>
      </span>
    </div>
  );
}

/* ---------- 탭 한 장 ---------- */
export function ExpiryN({
  stores,
  contracts,
  td,
  onShow,
  onNew,
  onInfo,
}: {
  stores: CStore[];
  contracts: Contract[];
  td: string;
  onShow: (c: Contract) => void;
  onNew: (tpl: TplKey, storeId?: string, renew?: boolean) => void;
  onInfo: (id: string) => void;
}) {
  const v = useOption('contract_exp');
  const m = expiryModel(stores, contracts, td);
  if (!m.rows.length)
    return (
      <div className="tb-stack tb-contract-x">
        <TbPanel title="가맹계약 만료 현황">
          <p className="tb-empty">
            가맹점이 아직 없어요. 가맹점을 매장 메뉴에 넣으면 계약 만료일을 여기에서 챙겨요.{' '}
            <Link className="tb-link" href="/stores">
              매장 메뉴
            </Link>
          </p>
        </TbPanel>
      </div>
    );
  return (
    <div className="tb-stack tb-contract-x">
      <TbPanel className="tb-hero">
        <ExpK m={m} />
        {v === 'b' ? <Line m={m} td={td} /> : v === 'c' ? <ExpTodo m={m} onShow={onShow} onNew={onNew} /> : <Windows m={m} />}
      </TbPanel>
      <StoreRows m={m} onShow={onShow} onNew={onNew} onInfo={onInfo} />
    </div>
  );
}
