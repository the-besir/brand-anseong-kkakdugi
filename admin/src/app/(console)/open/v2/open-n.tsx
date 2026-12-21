'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Icon, Sk, SkWrap, TbPanel, TbSelect, TbTag, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { PHASE2 } from '@/lib/phase';
import { META_FALLBACK, addDays, dDiff, dLabel, kd, type Brief, type Full, type LeadStage, type Meta, type Summary } from '../lead';
import { LeadN } from './lead-n';
import { PHASES, ago, agoTxt, dTxt, inTab, isActive, isTab, left, model, nextCheck, phaseOf, sortIn, today, waitOf, type M, type PhaseKey, type Tab, type Todo } from './model';
import './open-n.css';

/* =====================================================================
 * 가맹 개설 2차 ('n'): "누가 어느 단계에 있고, 날짜가 걸린 일은 며칠 남았나"를 먼저 보여 준다.
 *   조절 줄: 진행 중 · 전체 + 단계 고르기 (옛 단계 칩 열한 개와 같은 값 · 같은 순서, 주소 ?tab=)
 *   ① 윗부분 왼쪽: 진행 중인 문의(큰 숫자) · 챙길 일 · 이번 달 새 문의 · 계약 대기 · 오픈 준비 · 보류
 *      윗부분 오른쪽(선택지 open_top): A 단계 줄 · B 단계 칸 · C 챙길 일
 *   ② 사람들(선택지 open_list): A 단계별 묶음(창업 문의 · 숙려 기간 · 오픈 준비 · 오픈과 보류) · B 단계 판
 *   팝업: 창업 문의(v2/lead-n.tsx) — 옛 LeadForm 과 같은 값 · API · 버튼
 *   데이터 · 처리 함수는 옛 화면(page.tsx OpenLegacy)과 같다: leads/meta · leads/summary · leads · leads/:id
 * ===================================================================== */

const LV_OF = (l: Brief): '' | 'ok' | 'warn' | 'risk' =>
  l.stage === 'ON_HOLD' ? '' : l.stage === 'OPENED' ? 'ok' : l.coolingOff ? (l.coolingOff.left > 0 ? 'warn' : 'ok') : '';

function Lv({ tone, children }: { tone?: string; children: ReactNode }) {
  return <span className={`tb-lv ${tone ? `is-${tone}` : ''}`}>{children}</span>;
}

/** 여덟 단계 중 어디쯤인지: 한 칸 = 한 단계 (보류는 회색) */
function Track({ l, meta }: { l: Brief; meta: Meta }) {
  const hold = l.stage === 'ON_HOLD';
  const flow = meta.stages.filter((s) => s.key !== 'ON_HOLD');
  return (
    <span className="tb-open-track" aria-label={`${flow.length}단계 중 ${hold ? '보류' : `${l.stageIndex + 1}번째`}`}>
      {flow.map((s, i) => (
        <i key={s.key} className={!hold && i < l.stageIndex ? 'is-past' : !hold && i === l.stageIndex ? 'is-now' : ''} />
      ))}
    </span>
  );
}

/** 이름 옆 남은 날 (숙려 기간 · 오픈 목표) */
function dueOf(l: Brief): [string, string] | null {
  if (l.coolingOff) return l.coolingOff.left > 0 ? [dTxt(l.coolingOff.left), 'warn'] : ['계약 가능', 'ok'];
  if (phaseOf(l.stage).k === 'prep' && l.openTarget) {
    const n = left(l.openTarget);
    return [dTxt(n), n < 0 ? 'risk' : n <= 30 ? 'warn' : ''];
  }
  return null;
}

/* ---------- 조절 줄: 진행 중 · 전체 + 단계 ---------- */
function Ctl({ tab, go, m, meta }: { tab: Tab; go: (t: Tab) => void; m: M; meta: Meta }) {
  const stage = tab !== 'act' && tab !== 'all' ? tab : '';
  return (
    <div className="tb-ctl tb-open-ctl">
      <span className="tb-chips" role="group" aria-label="보기">
        <button type="button" className="tb-chip" aria-pressed={tab === 'act'} onClick={() => go('act')}>
          진행 중 {m.active}
        </button>
        <button type="button" className="tb-chip" aria-pressed={tab === 'all'} onClick={() => go('all')}>
          전체 {m.total}
        </button>
      </span>
      <TbSelect
        label="단계"
        value={stage}
        options={[{ value: '', label: '모든 단계' }, ...meta.stages.map((s) => ({ value: s.key, label: `${s.label} ${m.n(s.key)}` }))]}
        onChange={(v) => go(v ? (v as LeadStage) : 'act')}
      />
      {stage ? (
        <button type="button" className="tb-btn-text tb-btn" onClick={() => go('act')}>
          단계 풀기
        </button>
      ) : null}
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function OpenK({ m }: { m: M }) {
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">진행 중인 창업 문의</p>
      <p className="tb-hero-v">
        {m.active}
        <span className="tb-u">건</span>
      </p>
      <p className="tb-hero-d">
        {m.urgent ? <TbTag tone="warn">급한 일 {m.urgent}건</TbTag> : <TbTag tone="info">급한 일 없어요</TbTag>}
        <span>오픈 · 보류 빼고</span>
      </p>
      <dl className="tb-kv">
        <div>
          <dt>이번 달 새 문의</dt>
          <dd>{m.newThisMonth}건</dd>
        </div>
        <div>
          <dt>계약 대기</dt>
          <dd>
            <span>{m.waitOk ? `계약 가능 ${m.waitOk} · 숙려 중 ${m.waiting - m.waitOk}` : '숙려 기간 중'}</span>
            {m.waiting}건
          </dd>
        </div>
        <div>
          <dt>오픈 준비</dt>
          <dd>
            {m.nearOpen ? <span>가장 가까운 오픈 {dTxt(m.nearOpen.n)}</span> : null}
            {m.opening}곳
          </dd>
        </div>
        <div>
          <dt>보류</dt>
          <dd>
            <span>다시 연락할 문의</span>
            {m.hold}건
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 단계 줄 (단계마다 한 줄: 개수 막대 + 이름) ---------- */
function FlowRows({ m, meta, tab, pick }: { m: M; meta: Meta; tab: Tab; pick: (s: LeadStage) => void }) {
  const label = (s: LeadStage) => meta.stages.find((x) => x.key === s)?.label ?? s;
  return (
    <div className="tb-hero-c tb-open-top">
      <header className="tb-sec-h">
        <h2>단계 흐름</h2>
        <p>단계를 누르면 그 단계만 봐요</p>
      </header>
      <div className="tb-open-fr">
        {PHASES.map((p) => (
          <div key={p.k} className={`tb-open-fr-g is-${p.k}`}>
            <p className="tb-open-fr-p">{p.short}</p>
            <div className="tb-open-fr-rs">
              {p.stages.map((s) => {
                const L = sortIn(m.by.get(s) ?? []);
                const n = m.n(s);
                return (
                  <button key={s} type="button" className="tb-open-fr-r" aria-pressed={tab === s} onClick={() => pick(s)}>
                    <span className="l">{label(s)}</span>
                    <span className="v">
                      {n}
                      <span className="u">명</span>
                    </span>
                    <span className="b" aria-hidden="true">
                      <i style={{ width: `${(n / m.max) * 100}%` }} />
                    </span>
                    <span className="n">
                      {L.slice(0, 4).map((l) => {
                        const d = p.k === 'wait' || p.k === 'prep' ? dueOf(l) : null;
                        return (
                          <span key={l.id}>
                            {l.name || '이름 없음'}
                            {d ? <em className={d[1] ? `is-${d[1]}` : ''}>{d[0]}</em> : null}
                          </span>
                        );
                      })}
                      {L.length > 4 ? <span className="more">+{L.length - 4}</span> : null}
                      {!L.length ? <span className="none">없음</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 B: 단계 칸 (왼쪽 → 오른쪽 흐름, 칸마다 사람) ---------- */
function FlowCols({ m, meta, tab, pick }: { m: M; meta: Meta; tab: Tab; pick: (s: LeadStage) => void }) {
  const flow = meta.stages.filter((s) => s.key !== 'ON_HOLD');
  const hold = sortIn(m.by.get('ON_HOLD') ?? []);
  const span = (k: PhaseKey) => flow.filter((s) => phaseOf(s.key).k === k).length;
  return (
    <div className="tb-hero-c tb-open-top">
      <header className="tb-sec-h">
        <h2>단계 흐름</h2>
        <p>칸을 누르면 그 단계만 봐요</p>
      </header>
      <div className="tb-open-fc">
        <div className="tb-open-fc-ph" aria-hidden="true">
          {PHASES.map((p) => {
            const n = span(p.k);
            return n ? (
              <span key={p.k} style={{ gridColumn: `span ${n}` }}>
                {p.k === 'done' ? '완료' : p.short}
              </span>
            ) : null;
          })}
        </div>
        <div className="tb-open-fc-cs">
          {flow.map((s) => {
            const L = sortIn(m.by.get(s.key) ?? []);
            return (
              <button key={s.key} type="button" className="tb-open-fc-c" aria-pressed={tab === s.key} onClick={() => pick(s.key)}>
                <span className="l">{s.label}</span>
                <span className="v">
                  {m.n(s.key)}
                  <small>건</small>
                </span>
                <span className="n">
                  {L.slice(0, 3).map((l) => {
                    const d = dueOf(l);
                    return (
                      <span key={l.id}>
                        {l.name || '이름 없음'}
                        {d ? <em className={d[1] ? `is-${d[1]}` : ''}>{d[0]}</em> : null}
                      </span>
                    );
                  })}
                  {L.length > 3 ? <span className="more">+{L.length - 3}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
        <button type="button" className="tb-open-fc-hold" aria-pressed={tab === 'ON_HOLD'} onClick={() => pick('ON_HOLD')}>
          <span className="l">보류 {hold.length}건</span>
          <span className="n">{hold.map((l) => l.name).join(' · ') || '없음'}</span>
        </button>
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 챙길 일 (급한 것부터) ---------- */
function TodoList({ m, open, contract }: { m: M; open: (id: string) => void; contract: (id: string) => void }) {
  const L = m.todos.slice(0, 5);
  return (
    <div className="tb-hero-c tb-open-top">
      <header className="tb-sec-h">
        <h2>챙길 일</h2>
        <p>{m.todos.length ? `${m.todos.length}건 · 급한 것부터` : '없어요'}</p>
      </header>
      {L.length ? (
        <ul className="tb-open-todo">
          {L.map((x: Todo, i) => (
            <li key={`${x.l.id}-${i}`}>
              <span className={`due ${x.tone ? `is-${x.tone}` : ''}`}>
                <b>{x.due}</b>
                <em>{x.at}</em>
              </span>
              <div>
                <p className="t">{x.t}</p>
                <p className="d">{x.s}</p>
              </div>
              {x.contract && PHASE2 ? (
                <button type="button" className="tb-btn" onClick={() => contract(x.l.id)}>
                  계약서 만들기
                </button>
              ) : (
                <button type="button" className="tb-btn" onClick={() => open(x.l.id)}>
                  열기
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">날짜가 걸린 일이 없어요</p>
      )}
      {m.todos.length > L.length ? <p className="tb-foot">나머지 {m.todos.length - L.length}건은 아래 단계별 목록에 남은 날로 보여요.</p> : null}
    </div>
  );
}

/* ---------- 아래 A: 단계별 묶음 — 묶음마다 맞는 줄 ---------- */
type RowP = { l: Brief; meta: Meta; f?: Full; open: (id: string) => void; contract: (id: string) => void; ax?: { start: string; n: number } };

/** 줄 바탕 누르면 문의 팝업. 안의 버튼은 따로 */
function Row({ l, open, cls, children }: { l: Brief; open: (id: string) => void; cls: string; children: ReactNode }) {
  return (
    <div className={`tb-open-row ${cls}`} role="listitem" onClick={() => open(l.id)}>
      {children}
    </div>
  );
}
function Who({ l, open }: { l: Brief; open: (id: string) => void }) {
  return (
    <span className="who">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          open(l.id);
        }}
      >
        {l.name || '이름 없음'}
      </button>
      <em>{l.region || '지역 미입력'}</em>
    </span>
  );
}

function LeadRow({ l, meta, open }: RowP) {
  const n = ago(l.createdAt);
  return (
    <Row l={l} open={open} cls="is-lead">
      <Who l={l} open={open} />
      <span className="st">
        <Lv>{l.stageName}</Lv>
        <Track l={l} meta={meta} />
      </span>
      <span className="nx">
        <b>{l.next}</b>
        <em>
          {l.source || '경로 미입력'}
          {l.budget ? ` · 예산 ${l.budget}` : ''}
        </em>
      </span>
      <span className={`dd ${n >= 2 && l.stage === 'INQUIRY' ? 'is-warn' : ''}`}>
        <b>{n ? `${n}일째` : '오늘'}</b>
        <em>문의 {kd(l.createdAt)}</em>
      </span>
    </Row>
  );
}

function WaitRow({ l, f, open, contract, ax }: RowP) {
  const w = waitOf(l, f);
  if (!w) return null;
  const ok = w.left <= 0;
  // 모든 줄이 같은 날짜 칸을 쓴다: 오늘 칸 · 계약 가능일이 위아래로 맞는다
  const A = ax ?? { start: w.from, n: w.days + 1 };
  const now = today();
  return (
    <Row l={l} open={open} cls="is-wait">
      <Who l={l} open={open} />
      <span className="wt">
        <span className="tb-open-days" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${A.n}, minmax(0, 1fr))` }}>
          {Array.from({ length: A.n }, (_, i) => {
            const d = addDays(A.start, i);
            const inW = d >= w.from && d < w.okFrom;
            const cls = [inW ? (d < now ? 'is-on' : 'is-in') : '', d === now ? 'is-today' : '', d === w.okFrom ? 'is-ok' : ''].filter(Boolean).join(' ');
            return <i key={d} className={cls} />;
          })}
        </span>
        <span className="k">
          {dLabel(w.from)} 제공 · {w.days}일{f?.advised ? '(자문 받음)' : ''} → {dLabel(w.okFrom)} 계약 가능
        </span>
        {f && !f.nearbyDoc ? <span className="warn">인근 가맹점 현황 문서를 아직 안 줬어요</span> : null}
      </span>
      <span className={`dd ${ok ? 'is-ok' : 'is-warn'}`}>
        <b>{ok ? '계약 가능' : dTxt(w.left)}</b>
        <em>{ok ? `${-w.left}일 지남` : `${w.days - w.passed}일 남음`}</em>
      </span>
      <span className="act">
        {ok && PHASE2 ? (
          <button
            type="button"
            className="tb-btn"
            onClick={(e) => {
              e.stopPropagation();
              contract(l.id);
            }}
          >
            계약서 만들기
          </button>
        ) : null}
      </span>
    </Row>
  );
}

function PrepRow({ l, f, meta, open }: RowP) {
  const done = l.checklistDone ?? 0;
  const tot = l.checklistTotal || meta.checklist.length;
  const n = l.openTarget ? left(l.openTarget) : null;
  const nx = nextCheck(f, meta);
  const prep = meta.stages.filter((s) => phaseOf(s.key).k === 'prep');
  return (
    <Row l={l} open={open} cls="is-prep">
      <Who l={l} open={open} />
      <span className="st">
        <Lv>{l.stageName}</Lv>
        <span className="tb-open-track is-3" aria-hidden="true">
          {prep.map((s) => (
            <i key={s.key} className={s.key === l.stage ? 'is-now' : meta.stages.findIndex((x) => x.key === s.key) < l.stageIndex ? 'is-past' : ''} />
          ))}
        </span>
      </span>
      <span className="ck">
        <span className="tb-open-cells" aria-label={`오픈 준비 ${tot}개 중 ${done}개`}>
          {Array.from({ length: tot }, (_, i) => (
            <i key={i} className={i < done ? 'is-on' : ''} />
          ))}
          <b>
            {done}/{tot}
          </b>
        </span>
        <em>{nx ? `다음 준비: ${nx}` : done >= tot ? '준비 끝' : l.next}</em>
      </span>
      <span className={`dd ${n == null ? '' : n < 0 ? 'is-risk' : n <= 30 && done < tot ? 'is-warn' : ''}`}>
        <b>{n == null ? '날짜 없음' : dTxt(n)}</b>
        <em>{l.openTarget ? `오픈 ${dLabel(l.openTarget)}` : '오픈 목표일을 넣어 주세요'}</em>
      </span>
    </Row>
  );
}

function DoneRow({ l, meta, open }: RowP) {
  const opened = l.stage === 'OPENED';
  return (
    <Row l={l} open={open} cls="is-lead">
      <Who l={l} open={open} />
      <span className="st">
        <Lv tone={LV_OF(l)}>{l.stageName}</Lv>
        <Track l={l} meta={meta} />
      </span>
      <span className="nx">
        <b>{l.next}</b>
        <em>
          {l.source || '경로 미입력'}
          {l.budget ? ` · 예산 ${l.budget}` : ''}
        </em>
      </span>
      <span className="dd">
        <b>{opened && l.openTarget ? dLabel(l.openTarget) : agoTxt(ago(l.updatedAt))}</b>
        <em>{opened ? '오픈한 날' : '마지막 기록'}</em>
      </span>
    </Row>
  );
}

/** 숙려 기간 묶음의 날짜 칸: 가장 이른 제공일 ~ 가장 늦은 계약 가능일 (오늘 포함, 길어도 35일) */
function waitAxis(L: Brief[], full: Record<string, Full>) {
  const ws = L.map((l) => waitOf(l, full[l.id])).filter((x): x is NonNullable<typeof x> => !!x);
  if (!ws.length) return undefined;
  const now = today();
  const end = [now, ...ws.map((x) => x.okFrom)].sort().pop()!;
  let start = [now, ...ws.map((x) => x.from)].sort()[0];
  if (dDiff(start, end) > 34) start = addDays(end, -34);
  return { start, n: dDiff(start, end) + 1 };
}
function WaitHead({ ax }: { ax?: { start: string; n: number } }) {
  if (!ax) return <span>숙려 기간 · 하루 한 칸</span>;
  const ti = dDiff(ax.start, today());
  const head = Math.min(6, ax.n);
  return (
    <span className="tb-open-axis" style={{ gridTemplateColumns: `repeat(${ax.n}, minmax(0, 1fr))` }}>
      <span style={{ gridColumn: `1 / span ${head}` }}>{dLabel(ax.start)}</span>
      {ti >= 4 && ti <= ax.n - 5 ? (
        <span className="now" style={{ gridColumn: `${ti + 1}` }}>
          오늘
        </span>
      ) : null}
      <span className="end" style={{ gridColumn: `${ax.n - head + 1} / span ${head}` }}>
        {dLabel(addDays(ax.start, ax.n - 1))}
      </span>
    </span>
  );
}

const ROW: Record<PhaseKey, (p: RowP) => ReactNode> = { lead: LeadRow, wait: WaitRow, prep: PrepRow, done: DoneRow };
const HEAD: Record<PhaseKey, string[]> = {
  lead: ['이름 · 희망 지역', '단계', '다음 할 일', '문의한 지'],
  wait: ['이름 · 희망 지역', '숙려 기간 · 하루 한 칸', '계약까지', ''],
  prep: ['이름 · 희망 지역', '단계', '오픈 준비 · 열두 가지', '오픈까지'],
  done: ['이름 · 희망 지역', '단계', '다음 할 일', '날짜'],
};

function Phases({ m, meta, tab, full, open, contract }: { m: M; meta: Meta; tab: Tab; full: Record<string, Full>; open: (id: string) => void; contract: (id: string) => void }) {
  const rows = m.all.filter((l) => inTab(l, tab));
  return (
    <>
      {PHASES.map((p) => {
        const L = sortIn(rows.filter((l) => p.stages.includes(l.stage)));
        if (!L.length) return null;
        const ax = p.k === 'wait' ? waitAxis(L, full) : undefined;
        return (
          <TbPanel key={p.k} className={`tb-open-ph is-${p.k}`} title={p.label} note={`${L.length}${p.k === 'prep' ? '곳' : '건'} · ${p.note}`}>
            <div className={`tb-open-rows is-${p.k}`} role="list">
              <div className="tb-open-rh" aria-hidden="true">
                {HEAD[p.k].map((h, i) => (p.k === 'wait' && i === 1 ? <WaitHead key={i} ax={ax} /> : <span key={i}>{h}</span>))}
              </div>
              {L.map((l) => {
                const R = ROW[p.k];
                return <R key={l.id} l={l} meta={meta} f={full[l.id]} open={open} contract={contract} ax={ax} />;
              })}
            </div>
            {p.k === 'wait' ? (
              <p className="tb-legend tb-open-wkey">
                <span>
                  <i className="tb-sw tb-open-sw-on" />
                  지난 날
                </span>
                <span>
                  <i className="tb-sw tb-open-sw-in" />
                  남은 날
                </span>
                <span>
                  <i className="tb-sw tb-open-sw-now" />
                  오늘
                </span>
                <span>
                  <i className="tb-sw tb-open-sw-ok" />
                  계약 가능일
                </span>
              </p>
            ) : null}
          </TbPanel>
        );
      })}
    </>
  );
}

/* ---------- 아래 B: 단계 판 — 묶음마다 세로 칸, 사람마다 카드 ---------- */
function Board({ m, meta, tab, full, open }: { m: M; meta: Meta; tab: Tab; full: Record<string, Full>; open: (id: string) => void }) {
  const rows = m.all.filter((l) => inTab(l, tab));
  const lanes = PHASES.filter((p) => rows.some((l) => p.stages.includes(l.stage)));
  return (
    <TbPanel title="단계 판" note="묶음마다 한 칸 · 카드를 누르면 문의 내용">
      <div className="tb-open-board" style={{ gridTemplateColumns: `repeat(${lanes.length}, minmax(240px, 1fr))` }}>
        {lanes.map((p) => {
          const L = rows.filter((l) => p.stages.includes(l.stage));
          return (
            <section key={p.k} className="tb-open-lane" aria-label={p.label}>
              <header>
                <h3>{p.short}</h3>
                <span>
                  {L.length}
                  {p.k === 'prep' ? '곳' : '건'}
                </span>
              </header>
              {p.stages.map((s) => {
                const S = sortIn(L.filter((l) => l.stage === s));
                if (!S.length) return null;
                return (
                  <div key={s} className="tb-open-lane-g">
                    <p className="h">
                      {meta.stages.find((x) => x.key === s)?.label} <span>{S.length}</span>
                    </p>
                    {S.map((l) => {
                      const d = dueOf(l);
                      const f = full[l.id];
                      const warn = f && f.disclosedAt && !f.nearbyDoc && isActive(l.stage);
                      return (
                        <button key={l.id} type="button" className="tb-open-card" onClick={() => open(l.id)}>
                          <span className="t">
                            <b>{l.name || '이름 없음'}</b>
                            {d ? <Lv tone={d[1]}>{d[0]}</Lv> : l.stage === 'INQUIRY' ? <Lv tone={ago(l.createdAt) >= 2 ? 'warn' : ''}>{ago(l.createdAt) ? `${ago(l.createdAt)}일째` : '오늘'}</Lv> : null}
                          </span>
                          <span className="r">{l.region || '지역 미입력'}</span>
                          <span className="x">{l.next}</span>
                          {l.checklistDone != null && phaseOf(l.stage).k === 'prep' ? (
                            <span className="tb-open-cells is-s" aria-label={`오픈 준비 ${l.checklistDone}/${l.checklistTotal}`}>
                              {Array.from({ length: l.checklistTotal }, (_, i) => (
                                <i key={i} className={i < (l.checklistDone ?? 0) ? 'is-on' : ''} />
                              ))}
                              <b>
                                {l.checklistDone}/{l.checklistTotal}
                              </b>
                            </span>
                          ) : null}
                          {warn ? <span className="w">인근 가맹점 현황 문서 아직</span> : null}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </TbPanel>
  );
}

/* ---------- 불러오는 중 · 오류 · 비어 있음 ---------- */
function OpenSk() {
  return (
    <SkWrap label="창업 문의를 불러오는 중">
      <div className="tb-stack">
        <div className="tb-open-sk-ctl">
          <Sk w={160} h={36} r={12} />
          <Sk w={200} h={36} r={8} />
        </div>
        <TbPanel className="tb-hero">
          <div className="tb-hero-k">
            <Sk w={140} h={14} />
            <Sk w={96} h={40} r={8} style={{ marginTop: 16 }} />
            <Sk w={180} h={12} style={{ marginTop: 16 }} />
            <div className="tb-open-sk-kv">
              {[0, 1, 2, 3].map((i) => (
                <div key={i}>
                  <Sk w={[96, 72, 80, 48][i]} h={12} />
                  <Sk w={40} h={12} />
                </div>
              ))}
            </div>
          </div>
          <div className="tb-hero-c">
            <Sk w={96} h={18} />
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <div key={i} className="tb-open-sk-r">
                <Sk w={64} h={12} />
                <Sk w={[96, 96, 64, 96, 32, 32, 32][i]} h={8} r={4} />
                <Sk w={[160, 140, 100, 200, 60, 60, 60][i]} h={12} />
              </div>
            ))}
          </div>
        </TbPanel>
        <TbPanel>
          <Sk w={120} h={18} />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="tb-open-sk-r is-row">
              <Sk w={80} h={14} />
              <Sk w={64} h={18} r={4} />
              <Sk w={[220, 180, 240, 160][i]} h={14} />
              <Sk w={48} h={14} />
            </div>
          ))}
        </TbPanel>
      </div>
    </SkWrap>
  );
}

function Fail({ msg, onRetry }: { msg: string; onRetry: () => void }) {
  return (
    <TbPanel title="창업 문의를 불러오지 못했어요">
      <p className="tb-open-fail">
        {msg || '잠시 뒤 다시 해 주세요.'}
        <button type="button" className="tb-btn" onClick={onRetry}>
          <Icon name="refresh" size={16} />
          다시 불러오기
        </button>
      </p>
    </TbPanel>
  );
}

/* ---------- 화면 ---------- */
export function OpenN() {
  const router = useRouter();
  const { me } = useMe();
  const canWrite = me?.access.open === 'WRITE';
  const top = useOption('open_top');
  const list = useOption('open_list');

  const [meta, setMeta] = useState<Meta>(META_FALLBACK);
  const [sum, setSum] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Brief[] | null>(null);
  const [full, setFull] = useState<Record<string, Full>>({});
  const [err, setErr] = useState('');
  const [edit, setEdit] = useState<string | 'new' | null>(null);

  // 탭(옛 단계 칩)은 주소에서 바로 읽는다 (상태를 따로 두지 않아 ?tab= 링크가 그대로 열린다)
  const raw = useUrlParam('tab');
  const tab: Tab = isTab(raw, meta) ? raw : 'act';
  useEffect(() => {
    // 주소에 탭이 없거나 틀리면 기본 탭을 적어 둔다. 읽기는 지금 주소에서 다시 해서 링크로 연 탭을 덮지 않는다
    const v = new URLSearchParams(window.location.search).get('tab') ?? '';
    if (!isTab(v, META_FALLBACK)) setUrlParam('tab', 'act');
  }, []);
  const go = (t: Tab) => setUrlParam('tab', t);
  const pick = (s: LeadStage) => go(tab === s ? 'act' : s);

  useEffect(() => {
    api<Meta>('leads/meta')
      .then((m) => m?.stages?.length && setMeta(m))
      .catch(() => undefined);
  }, []);
  // 단계 판 · 숫자를 그리려면 모든 단계가 필요해서 전체를 한 번 읽고 화면에서 거른다 (옛 화면은 고른 칩마다 다시 읽었다)
  const reload = useCallback(() => {
    setErr('');
    api<Summary>('leads/summary')
      .then(setSum)
      .catch((e: Error) => toast(e.message));
    api<Brief[]>('leads?stage=all')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setErr(e.message || '창업 문의를 불러오지 못했어요');
      });
  }, []);
  useEffect(reload, [reload]);

  // 숙려 기간 · 오픈 준비 문의는 상세를 같이 읽는다: 자문 여부(7일) · 제공일 · 인근 가맹점 문서 · 남은 준비 항목
  useEffect(() => {
    if (!rows) return;
    const ids = rows.filter((l) => l.stage === 'DISCLOSED' || phaseOf(l.stage).k === 'prep').map((l) => l.id);
    let on = true;
    void Promise.allSettled(ids.map((id) => api<Full>(`leads/${id}`))).then((rs) => {
      if (!on) return;
      const out: Record<string, Full> = {};
      rs.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value?.id === ids[i]) out[ids[i]] = r.value;
      });
      setFull(out);
    });
    return () => {
      on = false;
    };
  }, [rows]);

  // 제목 줄 오른쪽: 창업 문의 등록
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const open = useCallback((id: string) => setEdit(id), []);
  const contract = useCallback((id: string) => router.push(`/contract?lead=${encodeURIComponent(id)}`), [router]);

  const portal =
    acts && canWrite
      ? createPortal(
          <button type="button" className="tb-btn tb-btn-pri" onClick={() => setEdit('new')}>
            창업 문의 등록
          </button>,
          acts,
        )
      : null;
  const popup = edit ? (
    <LeadN
      id={edit === 'new' ? null : edit}
      meta={meta}
      canWrite={canWrite}
      onClose={() => setEdit(null)}
      onSaved={() => {
        setEdit(null);
        reload();
      }}
    />
  ) : null;

  if (err && !rows)
    return (
      <>
        {portal}
        <div className="tb-stack">
          <Fail msg={err} onRetry={reload} />
        </div>
        {popup}
      </>
    );
  if (!rows)
    return (
      <>
        {portal}
        <OpenSk />
        {popup}
      </>
    );

  const m = model(rows, sum, full, meta);
  const shown = rows.filter((l) => inTab(l, tab)).length;

  return (
    <>
      {portal}
      <div className="tb-stack tb-open">
        <Ctl tab={tab} go={go} m={m} meta={meta} />
        {!m.total ? (
          <TbPanel title="아직 등록한 창업 문의가 없어요">
            <p className="tb-open-fail">
              전화 · 홈페이지 · 소개로 들어온 문의를 등록하면 오픈까지 단계별로 챙겨 드려요.
              {canWrite ? (
                <button type="button" className="tb-btn tb-btn-pri" onClick={() => setEdit('new')}>
                  창업 문의 등록
                </button>
              ) : null}
            </p>
          </TbPanel>
        ) : (
          <>
            <TbPanel className="tb-hero tb-open-hero">
              <OpenK m={m} />
              {top === 'b' ? (
                <FlowCols m={m} meta={meta} tab={tab} pick={pick} />
              ) : top === 'c' ? (
                <TodoList m={m} open={open} contract={contract} />
              ) : (
                <FlowRows m={m} meta={meta} tab={tab} pick={pick} />
              )}
            </TbPanel>
            {!shown ? (
              <TbPanel title={tab === 'act' || tab === 'all' ? '문의가 없어요' : `${meta.stages.find((s) => s.key === tab)?.label ?? ''} 0건`}>
                <p className="tb-empty">이 단계에 해당하는 문의가 없어요</p>
              </TbPanel>
            ) : (
              <div className="tb-open-list">
                {list === 'b' ? (
                  <Board m={m} meta={meta} tab={tab} full={full} open={open} />
                ) : (
                  <Phases m={m} meta={meta} tab={tab} full={full} open={open} contract={contract} />
                )}
              </div>
            )}
          </>
        )}
        <p className="tb-foot tb-open-law">
          정보공개서는 가맹금을 받거나 계약하기 <b>14일 전</b>까지 줘야 해요 (가맹희망자가 변호사 · 가맹거래사 자문을 받으면 7일). 인근 가맹점 현황 문서도 함께 줘야
          해요. 제공일부터 날짜를 세서, 그 전에 계약 단계로 옮기면 알려 드려요. 정확한 적용은 가맹거래사에게 한 번 확인해 주세요.
        </p>
      </div>
      {popup}
    </>
  );
}

