'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon, Sk, SkWrap, TbPanel, TbSelect, toast, type IconName, type TbOption } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { Detail, type Act } from './detail';
import {
  FILTERS,
  KIND,
  KIND_ORDER,
  ST_HEAD,
  agoText,
  dueOf,
  kindLabel,
  leftText,
  qOf,
  sortRows,
  stOf,
  viewOf,
  whoOf,
  type ApprovalRow,
  type Status,
} from './model';

/** D · E 의 '지난 일 · 끝난 일': 실행됐거나 거절 · 기한 지남으로 끝난 일 */
const DONE: Status[] = ['EXECUTED', 'REJECTED', 'EXPIRED'];

/* ---------- E 쉬운 승인함 (2차 검토 2026-12-19: '화면이 어렵다, 아이콘으로 구분이 가게') ----------
 *  어려운 말(실행 · 실행 전)을 무슨 일이 일어나는지로 바꾸고, 일의 종류는 아이콘 모양으로, 단계는 흐름(→)으로 보여 준다 */
const EK: Record<string, { icon: IconName; go: string; went: string; risk?: boolean }> = {
  'post.publish': { icon: 'image', go: '올라가요', went: '올라갔어요' },
  'review.reply': { icon: 'reply', go: '답글이 달려요', went: '답글을 달았어요' },
  'comment.reply': { icon: 'reply', go: '답글이 달려요', went: '답글을 달았어요' },
  'jette.order': { icon: 'logi', go: '발주가 들어가요', went: '발주를 넣었어요' },
  'message.send': { icon: 'send', go: '보내져요', went: '보냈어요' },
  'account.delete': { icon: 'trash', go: '지워져요', went: '지웠어요', risk: true },
};
const ekOf = (k: string) => EK[k] ?? { icon: 'approvals' as IconName, go: '실행돼요', went: '실행했어요' };
/** 이 일이 언제 · 어떻게 되는지 한 줄로 */
function whenOf(a: ApprovalRow): { text: string; tone: '' | 'warn' | 'risk' } {
  const go = ekOf(a.kind).go;
  const due = dueOf(a);
  if (a.status === 'FAILED') return { text: '나가다 멈췄어요', tone: 'risk' };
  if (a.status === 'EXECUTED') return { text: ekOf(a.kind).went, tone: '' };
  if (a.status === 'REJECTED') return { text: '거절했어요', tone: '' };
  if (a.status === 'EXPIRED') return { text: '기한이 지났어요', tone: '' };
  if (due) {
    const left = new Date(due).getTime() - Date.now();
    return { text: `${leftText(due)} ${go}`, tone: left < 6 * 3_600_000 ? 'warn' : '' };
  }
  return { text: a.status === 'APPROVED' ? `곧 ${go}` : `승인하면 바로 ${go}`, tone: '' };
}
const STEPS: [Status | 'done', string, IconName, string][] = [
  ['PENDING', '확인할 일', 'inbox', '깍두기와 직원이 맡긴 일이에요. 보고 승인해야 밖으로 나가요'],
  ['APPROVED', '나갈 차례', 'clock', '승인한 일이에요. 정한 시각이 되면 알아서 나가요'],
  ['done', '끝난 일', 'check', '나갔거나, 거절했거나, 기한이 지난 일이에요'],
  ['FAILED', '문제 생김', 'alert', '승인했지만 나가다 멈춘 일이에요. 이유를 보고 다시 맡겨 주세요'],
];
import './approvals-n.css';

/* =====================================================================
 * 승인함 2차: "지금 내가 승인할 일이 무엇이고, 무엇이 가장 급한가".
 *   조절 줄: 상태(대기 · 실행 전 · 실행됨 · 실패 · 거절 · 전체, 주소 ?st=) · 종류
 *   본문: 선택지 approvals_list
 *     A 목록 + 미리보기 — 왼쪽 할 일 목록(급한 순), 오른쪽에 고른 일의 실제 모양과 승인 · 고치기 · 거절
 *     B 펼친 카드 — 모든 일을 실제 모양 그대로 펼쳐 차례로
 *     C 종류별 묶음 — 게시물 · 답글 · 발주 · 알림톡 묶음, 줄에서 바로 승인, 누르면 펼침
 * 처리하면 다음 일로 바로 넘어간다. 데모 서버는 처리 결과를 기억하지 않아서, 서버가 돌려준 값으로 화면만 고친다.
 * ===================================================================== */

export function ApprovalsN() {
  const { me } = useMe();
  const [rows, setRows] = useState<ApprovalRow[] | null>(null);
  const [err, setErr] = useState('');
  const [over, setOver] = useState<Record<string, ApprovalRow>>({});
  const [users, setUsers] = useState<Record<string, string>>({});
  const [kind, setKind] = useState('');
  const [sel, setSel] = useState('');
  const view = useOption('approvals_list');
  const q = useUrlParam('st');
  const qd = view === 'd' || view === 'e';
  const done = qd && q === 'done';
  const st = done ? '' : stOf(q);
  const setSt = (s: Status | '' | 'done') => {
    setUrlParam('st', s === 'done' ? 'done' : qOf(s));
    setSel('');
    setKind('');
  };

  const load = useCallback(() => {
    setErr('');
    setRows(null);
    api<ApprovalRow[]>('approvals')
      .then(setRows)
      .catch((e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    api<{ id: string; name: string }[]>('users?kind=HQ')
      .then((L) => setUsers(Object.fromEntries(L.map((u) => [u.id, u.name]))))
      .catch(() => setUsers({}));
  }, []);

  const canWrite = me?.access.approvals === 'WRITE';
  const canApprove = !!me?.user.canApprove;

  const all = useMemo(() => (rows ?? []).map((a) => over[a.id] ?? a), [rows, over]);
  const cnt = useMemo(() => {
    const c: Record<string, number> = { '': all.length };
    for (const a of all) c[a.status] = (c[a.status] ?? 0) + 1;
    return c;
  }, [all]);
  const inSt = useMemo(() => all.filter((a) => (done ? DONE.includes(a.status) : !st || a.status === st)), [all, st, done]);
  const list = useMemo(() => sortRows(inSt.filter((a) => !kind || a.kind === kind), st), [inSt, kind, st]);
  const cur = list.find((a) => a.id === sel) ?? list[0] ?? null;

  /** 처리한 일을 화면에 반영하고, 다음 일을 고른다 */
  const settle = (a: ApprovalRow, next: ApprovalRow, msg: string) => {
    const i = list.findIndex((x) => x.id === a.id);
    const stays = !st || next.status === st;
    if (!stays) setSel((list[i + 1] ?? list[i - 1])?.id ?? '');
    setOver((o) => ({ ...o, [a.id]: next }));
    toast(msg);
  };
  const act: Act = {
    approve: async (a) => {
      try {
        const r = await api<ApprovalRow | undefined>(`approvals/${a.id}/approve`, { method: 'POST' });
        settle(a, r?.id ? { ...a, ...r, payload: a.payload } : { ...a, status: 'APPROVED', decidedAt: new Date().toISOString() }, '승인했어요');
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    reject: async (a, reason) => {
      try {
        const r = await api<ApprovalRow | undefined>(`approvals/${a.id}/reject`, { body: { reason } });
        settle(a, r?.id ? { ...a, ...r, payload: a.payload, reason: reason || r.reason } : { ...a, status: 'REJECTED', reason: reason || null, decidedAt: new Date().toISOString() }, '거절했어요');
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    save: async (a, payload) => {
      try {
        const r = await api<ApprovalRow | undefined>(`approvals/${a.id}`, { method: 'PATCH', body: { payload } });
        setOver((o) => ({ ...o, [a.id]: r?.id ? { ...a, ...r, payload } : { ...a, payload } }));
        toast('내용을 고쳤어요');
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
  };

  const kinds: TbOption[] = [
    { value: '', label: '모든 종류' },
    ...KIND_ORDER.filter((k) => inSt.some((a) => a.kind === k)).map((k) => ({ value: k, label: kindLabel(k), hint: `${inSt.filter((a) => a.kind === k).length}` })),
    ...[...new Set(inSt.map((a) => a.kind))].filter((k) => !KIND[k]).map((k) => ({ value: k, label: k })),
  ];

  const doneN = all.filter((a) => DONE.includes(a.status)).length;
  const stepN = (k: Status | 'done') => (k === 'done' ? doneN : (cnt[k] ?? 0));
  const stepOn = (k: Status | 'done') => (k === 'done' ? done : !done && st === k);
  const ctl = view === 'e' ? (
    <div className="tb-apf">
      <div className="tb-apf-bar" role="group" aria-label="일의 단계">
        {STEPS.map(([k, l, ic], i) => (
          <span key={k} className={`tb-apf-c ${k === 'FAILED' ? 'is-fail' : ''}`}>
            {i === 3 ? <i className="tb-apf-sep" aria-hidden="true" /> : i ? <span className="tb-apf-ar" aria-hidden="true"><Icon name="chevR" size={16} /></span> : null}
            <button type="button" className={`tb-apf-s ${k === 'FAILED' && stepN(k) ? 'is-risk' : ''}`} aria-pressed={stepOn(k)} onClick={() => setSt(k)}>
              <Icon name={ic} size={18} />
              {l}
              {rows ? <span className="n">{stepN(k)}</span> : null}
            </button>
          </span>
        ))}
      </div>
    </div>
  ) : view === 'd' ? (
    <div className="tb-ctl tb-approvals-ctl">
      <div className="tb-chips" role="group" aria-label="단계로 거르기">
        {(
          [
            ['PENDING', '승인할 일', cnt.PENDING ?? 0],
            ['APPROVED', '실행 전', cnt.APPROVED ?? 0],
            ['FAILED', '실패', cnt.FAILED ?? 0],
            ['done', '지난 일', doneN],
          ] as const
        ).map(([k, l, n]) => (
          <button
            key={k}
            type="button"
            className={`tb-chip ${k === 'FAILED' && n ? 'is-risk' : ''}`}
            aria-pressed={k === 'done' ? done : !done && st === k}
            onClick={() => setSt(k)}
          >
            {l}
            {rows ? <span className="n">{n}</span> : null}
          </button>
        ))}
      </div>
    </div>
  ) : (
    <div className="tb-ctl tb-approvals-ctl">
      <div className="tb-chips" role="group" aria-label="상태로 거르기">
        {FILTERS.map(([k, l]) => (
          <button key={l} type="button" className="tb-chip" aria-pressed={st === k} onClick={() => setSt(k)}>
            {l}
            {rows ? <span className="n">{cnt[k] ?? 0}</span> : null}
          </button>
        ))}
      </div>
      {rows && inSt.length ? <TbSelect label="종류" value={kind} options={kinds} onChange={(k) => (setKind(k), setSel(''))} /> : null}
    </div>
  );

  if (err)
    return (
      <div className="tb-stack tb-approvals">
        {ctl}
        <TbPanel>
          <p className="tb-empty tb-approvals-empty">
            승인함을 불러오지 못했어요. {err}{' '}
            <button type="button" className="tb-link" onClick={load}>
              다시 불러오기
            </button>
          </p>
        </TbPanel>
      </div>
    );
  if (!rows)
    return (
      <div className="tb-stack tb-approvals">
        {ctl}
        <Loading />
      </div>
    );

  const who = (a: ApprovalRow) => whoOf(a, users);
  const failed = cnt.FAILED ?? 0;
  const props = { list, st, who, act, canWrite, canApprove };
  return (
    <div className="tb-stack tb-approvals">
      {ctl}
      {!list.length && !(qd && inSt.length) ? (
        <Empty st={st} kind={kind} failed={failed} goFailed={() => setSt('FAILED')} clearKind={() => setKind('')} />
      ) : qd ? (
        <Queue {...props} easy={view === 'e'} done={done} all={inSt} kind={kind} setKind={setKind} cur={cur} pick={setSel} failed={failed} goFailed={() => setSt('FAILED')} />
      ) : view === 'b' ? (
        <Cards {...props} />
      ) : view === 'c' ? (
        <Groups {...props} />
      ) : (
        <Split {...props} cur={cur} pick={setSel} failed={failed} goFailed={() => setSt('FAILED')} />
      )}
      <p className="tb-foot">
        밖으로 나가는 일(게시 · 답글 · 발주 입력 · 문자)은 여기서 승인해야 실행돼요. 사람이 맡긴 일과 자동(루틴)이 만든 일이 함께 모여요. 승인 권한은 설정 › 사용자에서 정해요.
      </p>
    </div>
  );
}

type Props = {
  list: ApprovalRow[];
  st: Status | '';
  who: (a: ApprovalRow) => string;
  act: Act;
  canWrite: boolean;
  canApprove: boolean;
};

/* ---------- 큰 숫자 + 한 줄 ---------- */
function Summary({ list, st, failed, goFailed }: { list: ApprovalRow[]; st: Status | ''; failed: number; goFailed: () => void }) {
  const now = Date.now();
  const soon = list.filter((a) => {
    const d = dueOf(a);
    return d && new Date(d).getTime() - now < 6 * 3_600_000;
  }).length;
  const oldest = st === 'PENDING' ? [...list].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0] : null;
  return (
    <div className="tb-approvals-sum">
      <p className="tb-hero-l">{ST_HEAD[st]}</p>
      <p className="tb-hero-v">
        {list.length}
        <span className="tb-u">건</span>
      </p>
      {st === 'PENDING' ? (
        <p className="tb-hero-d">
          {soon ? <span className="tb-lv is-warn">6시간 안에 실행 {soon}건</span> : null}
          {oldest ? <span>가장 오래 기다린 일 {agoText(oldest.createdAt)}</span> : null}
        </p>
      ) : null}
      {st === 'PENDING' && failed ? (
        <p className="tb-approvals-fail">
          <span className="tb-lv is-risk">실패 {failed}건</span>
          <span>승인했지만 실행하다 멈췄어요</span>
          <button type="button" className="tb-link" onClick={goFailed}>
            보기
          </button>
        </p>
      ) : null}
    </div>
  );
}

/* ---------- 목록 한 줄 (A · C 가 같이 씀) ---------- */
function RowBody({ a, who }: { a: ApprovalRow; who: string }) {
  const v = viewOf(a);
  const due = dueOf(a);
  const live = a.status === 'PENDING' || a.status === 'APPROVED';
  return (
    <>
      <span className="k">
        {kindLabel(a.kind)}
        {a.status === 'FAILED' ? <span className="tb-lv is-risk">실패</span> : null}
        {due && live ? <span className="due">{leftText(due)} 실행</span> : null}
      </span>
      <span className="t">{v.title}</span>
      {v.sub ? <span className="s">{v.sub}</span> : null}
      <span className="w">
        {who ? `${who} · ` : ''}
        {agoText(a.status === 'PENDING' ? a.createdAt : (a.decidedAt ?? a.createdAt))}
      </span>
    </>
  );
}

/* 휴대폰(860 이하)에서는 처리 칸이 목록 아래에 있어서, 줄을 누르면 처리 칸으로 내려간다. PC 는 그대로 */
function pickNear(pick: (id: string) => void, id: string, pane: string) {
  pick(id);
  if (typeof window === 'undefined' || !window.matchMedia('(max-width: 860px)').matches) return;
  requestAnimationFrame(() => document.querySelector(pane)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}

/* ---------- A 목록 + 미리보기 ---------- */
function Split({ list, st, who, act, canWrite, canApprove, cur, pick, failed, goFailed }: Props & { cur: ApprovalRow | null; pick: (id: string) => void; failed: number; goFailed: () => void }) {
  return (
    <TbPanel className="tb-approvals-split">
      <div className="tb-approvals-side">
        <Summary list={list} st={st} failed={failed} goFailed={goFailed} />
        <ul className="tb-approvals-list" aria-label="할 일 목록">
          {list.map((a) => (
            <li key={a.id}>
              <button type="button" className="tb-approvals-row" aria-current={cur?.id === a.id ? 'true' : undefined} onClick={() => pickNear(pick, a.id, '.tb-approvals-split .tb-approvals-pane')}>
                <RowBody a={a} who={who(a)} />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="tb-approvals-pane">{cur ? <Detail key={cur.id} a={cur} who={who(cur)} act={act} canWrite={canWrite} canApprove={canApprove} layout="pane" /> : null}</div>
    </TbPanel>
  );
}

/* ---------- E 줄: 종류 아이콘 · 제목 · 내용 · 언제 어떻게 되는지 ---------- */
function EasyRow({ a, who }: { a: ApprovalRow; who: string }) {
  const v = viewOf(a);
  const k = ekOf(a.kind);
  const w = whenOf(a);
  return (
    <>
      <span className={`i ${k.risk || a.status === 'FAILED' ? 'is-risk' : ''}`} aria-hidden="true">
        <Icon name={k.icon} size={20} />
      </span>
      <span className="t">{v.title}</span>
      {v.sub ? <span className="s">{v.sub}</span> : null}
      <span className="m">
        {kindLabel(a.kind)} · {who ? `${who} · ` : ''}
        {agoText(a.status === 'PENDING' ? a.createdAt : (a.decidedAt ?? a.createdAt))}
      </span>
      <span className={`w ${w.tone ? `is-${w.tone}` : ''}`}>
        {w.tone === 'warn' ? <Icon name="clock" size={14} /> : null}
        {w.text}
      </span>
    </>
  );
}
/** E 처리 칸 위: 이 일이 승인하면 어떻게 되는지 한 줄 */
function EasyHead({ a }: { a: ApprovalRow }) {
  const k = ekOf(a.kind);
  const w = whenOf(a);
  return (
    <p className={`tb-apq-eh ${w.tone ? `is-${w.tone}` : ''}`}>
      <span className={`i ${k.risk || a.status === 'FAILED' ? 'is-risk' : ''}`} aria-hidden="true">
        <Icon name={k.icon} size={18} />
      </span>
      <b>{kindLabel(a.kind)}</b>
      <span>{w.text}</span>
    </p>
  );
}

/* ---------- D 처리 대기열 (검토 메모 2026-12-19: 승인함을 '할 일을 하나씩 처리하는 곳'으로 다시) ----------
 *  왼쪽: 한 줄 요약 · 종류 칩 · 급한 순 줄 (곧 나가요 / 기다리는 중). 상자 없이 흰 바탕에 선으로 나눈다
 *  오른쪽: 고른 일의 실제 모양 + 거절 · 고치기 · 승인. 위에 'n / 전체'와 이전 · 다음. 화면을 내려도 따라온다 */
function Queue({
  list,
  all,
  st,
  done,
  who,
  act,
  canWrite,
  canApprove,
  kind,
  setKind,
  cur,
  pick,
  failed,
  goFailed,
  easy,
}: Props & {
  easy?: boolean;
  all: ApprovalRow[];
  done: boolean;
  kind: string;
  setKind: (k: string) => void;
  cur: ApprovalRow | null;
  pick: (id: string) => void;
  failed: number;
  goFailed: () => void;
}) {
  const now = Date.now();
  const pend = st === 'PENDING';
  const soonOf = (a: ApprovalRow) => {
    const d = dueOf(a);
    return !!d && new Date(d).getTime() - now < 6 * 3_600_000;
  };
  const soon = pend ? list.filter(soonOf) : [];
  const rest = pend ? list.filter((a) => !soonOf(a)) : list;
  const oldest = pend ? [...list].sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0] : null;
  const kinds = [...KIND_ORDER, ...new Set(all.map((a) => a.kind).filter((k) => !KIND_ORDER.includes(k)))].filter((k) => all.some((a) => a.kind === k));
  const i = cur ? list.findIndex((a) => a.id === cur.id) : -1;
  const head = easy ? (STEPS.find(([k]) => (k === 'done' ? done : !done && st === k))?.[1] ?? ST_HEAD[st]) : done ? '지난 일' : ST_HEAD[st];

  const rowOf = (a: ApprovalRow) => (
    <li key={a.id}>
      <button type="button" className={`tb-apq-r ${easy ? 'is-e' : ''}`} aria-current={cur?.id === a.id ? 'true' : undefined} onClick={() => pickNear(pick, a.id, '.tb-apq-pane')}>
        {easy ? <EasyRow a={a} who={who(a)} /> : <RowBody a={a} who={who(a)} />}
      </button>
    </li>
  );
  return (
    <div className={`tb-apq ${easy ? 'is-e' : ''}`}>
      <div className="tb-apq-side">
        <header className="tb-apq-h">
          <h2>
            {head} <span>{list.length}건</span>
          </h2>
          <p>
            {easy
              ? STEPS.find(([k]) => (k === 'done' ? done : !done && st === k))?.[3]
              : pend
              ? [soon.length ? `6시간 안에 나가는 일 ${soon.length}건` : '', oldest ? `가장 오래 기다린 일 ${agoText(oldest.createdAt)}` : ''].filter(Boolean).join(' · ') || '급한 일부터 위에 있어요'
              : '최근에 처리한 것부터'}
          </p>
        </header>
        {pend && failed && !easy ? (
          <p className="tb-apq-fail">
            <span className="tb-lv is-risk">실패 {failed}건</span>
            승인했지만 실행하다 멈췄어요
            <button type="button" className="tb-link" onClick={goFailed}>
              보기
            </button>
          </p>
        ) : null}
        {kinds.length > 1 ? (
          <div className={`tb-apq-k ${easy ? 'is-e' : ''}`} role="group" aria-label="종류로 거르기">
            <button type="button" className="tb-chip" aria-pressed={!kind} onClick={() => setKind('')}>
              모두 <span className="n">{all.length}</span>
            </button>
            {kinds.map((k) => (
              <button key={k} type="button" className="tb-chip" aria-pressed={kind === k} onClick={() => setKind(kind === k ? '' : k)}>
                {easy ? <Icon name={ekOf(k).icon} size={16} /> : null}
                {kindLabel(k)} <span className="n">{all.filter((a) => a.kind === k).length}</span>
              </button>
            ))}
          </div>
        ) : null}
        {!list.length ? (
          <p className="tb-apq-none">
            {kindLabel(kind)} 중에는 해당하는 일이 없어요.{' '}
            <button type="button" className="tb-link" onClick={() => setKind('')}>
              모든 종류 보기
            </button>
          </p>
        ) : pend && soon.length && rest.length ? (
          <>
            <h3 className={`tb-apq-g ${easy ? 'is-soon' : ''}`}>
              {easy ? <Icon name="clock" size={16} /> : null}곧 나가요 <span>6시간 안 · {soon.length}</span>
            </h3>
            <ul className="tb-apq-l">{soon.map(rowOf)}</ul>
            <h3 className="tb-apq-g">
              기다리는 중 <span>{rest.length}</span>
            </h3>
            <ul className="tb-apq-l">{rest.map(rowOf)}</ul>
          </>
        ) : (
          <ul className="tb-apq-l">{list.map(rowOf)}</ul>
        )}
      </div>
      {cur ? (
        <div className="tb-apq-pane">
          <nav className="tb-apq-nav" aria-label="앞뒤 일로">
            {easy ? <EasyHead a={cur} /> : null}
            <span>
              <b>{i + 1}</b> / {list.length}
            </span>
            <button type="button" className={`tb-btn is-s ${easy ? 'tb-apq-mv' : ''}`} disabled={i <= 0} onClick={() => pick(list[i - 1].id)}>
              {easy ? <Icon name="chevL" size={16} /> : null}
              이전
            </button>
            <button type="button" className={`tb-btn is-s ${easy ? 'tb-apq-mv is-next' : ''}`} disabled={i >= list.length - 1} onClick={() => pick(list[i + 1].id)}>
              다음
              {easy ? <Icon name="chevR" size={16} /> : null}
            </button>
          </nav>
          <div className="tb-approvals-pane">
            <Detail key={cur.id} a={cur} who={who(cur)} act={act} canWrite={canWrite} canApprove={canApprove} layout="pane" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- B 펼친 카드 ---------- */
function Cards({ list, st, who, act, canWrite, canApprove }: Props) {
  return (
    <TbPanel title={ST_HEAD[st]} note={`${list.length}건 · ${st === 'PENDING' ? '실행 시각이 가까운 것부터, 그다음 오래 기다린 것부터' : '최근에 처리한 것부터'}`}>
      <div className="tb-approvals-cards">
        {list.map((a) => (
          <Detail key={a.id} a={a} who={who(a)} act={act} canWrite={canWrite} canApprove={canApprove} layout="card" />
        ))}
      </div>
    </TbPanel>
  );
}

/* ---------- C 종류별 묶음 ---------- */
function Groups({ list, st, who, act, canWrite, canApprove }: Props) {
  const [open, setOpen] = useState('');
  const [busy, setBusy] = useState('');
  const keys = [...KIND_ORDER, ...new Set(list.map((a) => a.kind).filter((k) => !KIND_ORDER.includes(k)))].filter((k) => list.some((a) => a.kind === k));
  const quick = async (a: ApprovalRow) => {
    setBusy(a.id);
    await act.approve(a);
    setBusy('');
  };
  return (
    <TbPanel title={ST_HEAD[st]} note={`${list.length}건 · 종류마다 묶었어요 · 줄을 누르면 내용을 펼쳐요`}>
      <div className="tb-approvals-grps">
        {keys.map((k) => {
          const L = list.filter((a) => a.kind === k);
          return (
            <section key={k} className="tb-approvals-grp">
              <header>
                <h3>
                  {kindLabel(k)}
                  <span>{L.length}건</span>
                </h3>
                {st === 'PENDING' && KIND[k] ? <p>{KIND[k].after}</p> : null}
              </header>
              <ul>
                {L.map((a) => {
                  const on = open === a.id;
                  const pend = a.status === 'PENDING';
                  return (
                    <li key={a.id} className={on ? 'is-open' : ''}>
                      <div className="tb-approvals-grow">
                        <button type="button" className="tb-approvals-row" aria-expanded={on} onClick={() => setOpen(on ? '' : a.id)}>
                          <RowBody a={a} who={who(a)} />
                        </button>
                        {pend && canApprove && !on ? (
                          <span className="qa">
                            <button type="button" className="tb-btn" onClick={() => setOpen(a.id)}>
                              열기
                            </button>
                            {a.kind !== 'account.delete' ? (
                              <button type="button" className="tb-btn tb-btn-pri" disabled={busy === a.id} onClick={() => void quick(a)}>
                                승인
                              </button>
                            ) : null}
                          </span>
                        ) : null}
                      </div>
                      {on ? <Detail a={a} who={who(a)} act={act} canWrite={canWrite} canApprove={canApprove} layout="inline" /> : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </TbPanel>
  );
}

/* ---------- 비어 있음 · 불러오는 중 ---------- */
function Empty({ st, kind, failed, goFailed, clearKind }: { st: Status | ''; kind: string; failed: number; goFailed: () => void; clearKind: () => void }) {
  return (
    <TbPanel>
      <div className="tb-approvals-none">
        <p className="t">{kind ? `${kindLabel(kind)} 중에는 해당하는 일이 없어요` : st === 'PENDING' ? '승인을 기다리는 일이 없어요' : '해당하는 일이 없어요'}</p>
        <p className="d">
          {kind ? (
            <button type="button" className="tb-link" onClick={clearKind}>
              모든 종류 보기
            </button>
          ) : st === 'PENDING' ? (
            '게시물 · 답글 · 발주 입력 · 문자가 생기면 여기에 모여요.'
          ) : (
            '다른 상태를 골라 보세요.'
          )}
        </p>
        {st === 'PENDING' && failed && !kind ? (
          <p className="d">
            실행하다 실패한 일이 {failed}건 있어요.{' '}
            <button type="button" className="tb-link" onClick={goFailed}>
              실패 보기
            </button>
          </p>
        ) : null}
      </div>
    </TbPanel>
  );
}

function Loading() {
  return (
    <SkWrap label="승인함을 불러오는 중">
      <section className="tb-panel tb-approvals-split">
        <div className="tb-approvals-side">
          <div className="tb-approvals-sum">
            <Sk w={120} h={14} />
            <Sk w={96} h={48} style={{ marginTop: 12 }} />
          </div>
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="tb-approvals-skr">
              <Sk w={64} h={12} />
              <Sk w="80%" h={14} />
              <Sk w="60%" h={12} />
            </div>
          ))}
        </div>
        <div className="tb-approvals-pane">
          <div className="tb-approvals-skp">
            <Sk w={160} h={18} />
            <Sk w="40%" h={12} />
            <Sk h={240} r={8} style={{ marginTop: 16 }} />
          </div>
        </div>
      </section>
    </SkWrap>
  );
}
