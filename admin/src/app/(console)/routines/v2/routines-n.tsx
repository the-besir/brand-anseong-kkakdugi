'use client';

import './routines-n.css';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, SkKpis, SkTable, SkWrap, TbPanel, TbSeg, TbSelect, TbTag, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';

/* =====================================================================
 * 루틴 2차: "멈춘 루틴이 있나, 다음엔 뭐가 도나"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 확인할 루틴 수(큰 숫자) · 상태 막대 · 켜진 루틴 · 실행 중 · 다음 실행 · 오늘 실행
 *      윗부분 오른쪽(선택지 rt_top): A 확인할 루틴 · B 곧 도는 루틴
 *   ② 모든 루틴(선택지 rt_list): A 하는 일별 묶음 · B 상태순 한 목록. 줄마다 일정 · 최근 실행 · 다음 · 켜기 · 지금 실행
 *   ③ 실행 기록(선택지 rt_log): A 날짜별 · B 한 목록. 루틴으로 거르고 새로고침
 *   팝업: 일정 바꾸기(cron), 지금 실행 확인. 옛 화면과 같은 API 를 쓴다
 * ===================================================================== */

interface Run {
  id: string;
  routineKey: string;
  trigger: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  summary: Record<string, unknown> | null;
  error: string | null;
}
interface RoutineRow {
  key: string;
  label: string;
  desc: string;
  schedule: string;
  defaultSchedule: string;
  scheduleText: string;
  enabled: boolean;
  /** 2차 기능이라 꺼져 있음 (서버 PHASE2=on 으로 켬) */
  phase2?: boolean;
  running: boolean;
  last: Run | null;
  next: string | null;
}

/* ---------- 상태 ---------- */
type Lv = 'risk' | 'warn' | 'run' | 'ok' | 'idle' | 'off';
const ST: Record<string, [string, Lv]> = {
  ok: ['성공', 'ok'],
  partial: ['일부 실패', 'warn'],
  failed: ['실패', 'risk'],
  skipped: ['할 일 없음', 'idle'],
  running: ['실행 중', 'run'],
};
const stOf = (s: string): [string, Lv] => ST[s] ?? [s, 'idle'];
/** 루틴 한 줄의 상태: 꺼짐 → 실행 중 → 최근 실행 결과 */
const lvOf = (r: RoutineRow): Lv => (!r.enabled ? 'off' : r.running ? 'run' : r.last ? stOf(r.last.status)[1] : 'idle');
const ORDER: Lv[] = ['risk', 'warn', 'run', 'ok', 'idle', 'off'];
const needs = (r: RoutineRow) => r.enabled && !r.running && (r.last?.status === 'failed' || r.last?.status === 'partial');

function Chip({ s }: { s: string }) {
  const [l, lv] = stOf(s);
  return <span className={`tb-lv is-${lv}`}>{l}</span>;
}

/* ---------- 하는 일 묶음 (키 앞머리로 나눈다) ---------- */
const GROUPS = [
  ['sales', '매출 · 발주', 'POS · 제때에서 매출과 발주를 가져와요'],
  ['sns', '리뷰 · SNS', '네이버 리뷰 · 인스타 · 스레드를 가져오고 올려요'],
  ['note', '알림 · 리포트', '본사 · 점주에게 보내는 알림과 정산서'],
  ['sys', '수집기 · 정리', '맥미니 수집기 상태를 보고 오래된 기록을 지워요'],
] as const;
type G = (typeof GROUPS)[number][0];
function groupOf(k: string): G {
  if (/^(pos|jette)\./.test(k)) return 'sales';
  if (/^(report|orders|billing|contract|settle|kakao)\./.test(k)) return 'note';
  if (/^(collector\.(stats|reviews|igComments)|sns\.|meta\.|posts\.|review\.)/.test(k)) return 'sns';
  return 'sys';
}

/* ---------- 글자 ---------- */
const pad2 = (n: number) => String(n).padStart(2, '0');
const hm = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const md = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
function dayName(d: Date) {
  const t = new Date();
  if (dayKey(d) === dayKey(t)) return '오늘';
  const y = new Date(t);
  y.setDate(t.getDate() - 1);
  if (dayKey(d) === dayKey(y)) return '어제';
  return md(d);
}
/** 오늘이면 시각만, 아니면 '어제 09:00' · '12월 14일 05:00' */
const when = (iso: string | null) => {
  if (!iso) return '—';
  const d = new Date(iso);
  const n = dayName(d);
  return n === '오늘' ? hm(d) : `${n} ${hm(d)}`;
};
/** 다음 실행 칸 값은 '2026-12-20T14:20' 처럼 한국 시각 글자로 온다 */
const nextDate = (s: string | null) => (s ? new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)), Number(s.slice(11, 13)), Number(s.slice(14, 16))) : null);
const nextText = (s: string | null) => {
  const d = nextDate(s);
  if (!d) return '—';
  const n = dayName(d);
  return n === '오늘' ? hm(d) : `${n === '어제' ? md(d) : n} ${hm(d)}`;
};
const untilText = (s: string | null) => {
  const d = nextDate(s);
  if (!d) return '';
  const m = Math.round((d.getTime() - Date.now()) / 60000);
  if (m <= 0) return '곧';
  if (m < 60) return `${m}분 뒤`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}시간 뒤`;
  return `${Math.floor(m / 1440)}일 뒤`;
};
const SUM_KO: Record<string, [string, string]> = {
  jobs: ['작업', '개'],
  checked: ['확인', '건'],
  notified: ['알림', '건'],
  notifications: ['알림', '건'],
  runs: ['실행 기록', '건'],
  date: ['날짜', ''],
  mode: ['방식', ''],
  reason: ['', ''],
};
const sumText = (s: Record<string, unknown> | null) =>
  s
    ? Object.entries(s)
        .filter(([k]) => k !== 'status')
        .map(([k, v]) => {
          const [n, u] = SUM_KO[k] ?? [k, ''];
          const val = typeof v === 'object' ? JSON.stringify(v) : String(v);
          return n ? `${n} ${val}${typeof v === 'number' ? u : ''}` : val;
        })
        .join(' · ')
    : '';
const resultText = (x: Run) => x.error ?? sumText(x.summary);

/* =====================================================================
 * 팝업 (연동 · 발주 2차 팝업과 같은 생김새). 휴대폰에서는 틀이 아래 판으로 바꾼다
 * ===================================================================== */
function Dialog({
  title,
  note,
  footer,
  onClose,
  persist,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  persist?: boolean;
  children?: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  const tid = useId();
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    setMounted(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const back = document.activeElement as HTMLElement | null;
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
      back?.focus?.();
    };
  }, []);
  useEffect(() => {
    if (mounted && !box.current?.contains(document.activeElement)) box.current?.focus();
  }, [mounted]);

  if (!mounted) return null;
  return createPortal(
    <div className="tb tb-rt-dlg" onPointerDown={(e) => e.target === e.currentTarget && !persist && onClose()}>
      <div ref={box} className="tb-rt-dlg-box" role="dialog" aria-modal="true" aria-labelledby={tid} tabIndex={-1}>
        <header className="tb-rt-dlg-h">
          <div>
            <h2 id={tid}>{title}</h2>
            {note ? <p>{note}</p> : null}
          </div>
          <button type="button" className="tb-rt-dlg-x" aria-label="닫기" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {children ? <div className="tb-rt-dlg-b">{children}</div> : null}
        {footer ? <footer className="tb-rt-dlg-f">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}

const EXAMPLES: [string, string][] = [
  ['0 6,9 * * *', '매일 06:00 · 09:00'],
  ['*/20 8-23 * * *', '08~23시 20분마다'],
  ['0 10 * * 1', '매주 월요일 10:00'],
];

/** 일정 바꾸기: 옛 화면과 같은 cron 식. 저장 · 기본으로 되돌리기 */
function ScheduleDialog({ r, onClose, onSave }: { r: RoutineRow; onClose: () => void; onSave: (s: string | null) => Promise<void> }) {
  const [v, setV] = useState(r.schedule);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const custom = r.schedule !== r.defaultSchedule;
  const save = async (s: string | null) => {
    if (s !== null && !s) return toast('일정을 넣어 주세요');
    setBusy(true);
    await onSave(s);
    setBusy(false);
  };
  useEffect(() => {
    const t = setTimeout(() => input.current?.focus(), 60);
    return () => clearTimeout(t);
  }, []);
  return (
    <Dialog
      title={`${r.label} 일정`}
      note={`지금: ${r.scheduleText}${custom ? ' (바꾼 일정)' : ''}`}
      onClose={onClose}
      persist={v !== r.schedule}
      footer={
        <>
          {custom ? (
            <span className="tb-rt-dlg-side">
              <button type="button" className="tb-btn tb-btn-text" disabled={busy} onClick={() => void save(null)}>
                기본으로 되돌리기
              </button>
            </span>
          ) : null}
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy || v.trim() === r.schedule} onClick={() => void save(v.trim())}>
            {busy ? '저장하는 중' : '저장'}
          </button>
        </>
      }
    >
      <label className="tb-rt-f">
        <span>cron 식 · 분 시 일 월 요일 순서, 한국 시간</span>
        <input
          ref={input}
          className="tb-in tb-rt-cron"
          value={v}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setV(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && v.trim() !== r.schedule && void save(v.trim())}
        />
      </label>
      <div className="tb-rt-ex">
        <p>눌러서 넣기</p>
        <ul>
          {EXAMPLES.map(([c, t]) => (
            <li key={c}>
              <button type="button" onClick={() => setV(c)}>
                <code>{c}</code>
                <span>{t}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <dl className="tb-rt-def">
        <dt>기본 일정</dt>
        <dd>
          <code>{r.defaultSchedule}</code>
        </dd>
      </dl>
    </Dialog>
  );
}

/** 지금 실행 확인 (옛 화면의 브라우저 확인 창 대신) */
function RunDialog({ r, onClose, onRun }: { r: RoutineRow; onClose: () => void; onRun: () => void }) {
  return (
    <Dialog
      title={`'${r.label}'을 지금 실행할까요?`}
      note={r.desc}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            취소
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={onRun}>
            지금 실행
          </button>
        </>
      }
    >
      <p className="tb-rt-dlg-t">
        정해진 일정({r.scheduleText})과 상관없이 한 번 더 돌아요. {r.enabled ? `다음 일정 실행은 ${nextText(r.next)}이에요.` : '지금은 꺼져 있어서 일정대로는 돌지 않아요.'}
      </p>
    </Dialog>
  );
}

/* =====================================================================
 * 화면
 * ===================================================================== */
type Ctx = {
  busy: string;
  run: (r: RoutineRow) => void;
  edit: (r: RoutineRow) => void;
  toggle: (r: RoutineRow, on: boolean) => void;
  logOf: (r: RoutineRow) => void;
};

function Switch({ r, x }: { r: RoutineRow; x: Ctx }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={r.enabled}
      aria-label={`${r.label} ${r.enabled ? '끄기' : '켜기'}`}
      title={r.phase2 ? '2차 기능이라 아직 켤 수 없어요' : undefined}
      className={`tb-rt-sw ${r.enabled ? 'is-on' : ''}`}
      disabled={r.phase2}
      onClick={() => x.toggle(r, !r.enabled)}
    >
      <i />
    </button>
  );
}
function RunBtn({ r, x, cls = '' }: { r: RoutineRow; x: Ctx; cls?: string }) {
  const b = x.busy === r.key;
  return (
    <button type="button" className={`tb-btn is-s ${cls}`} disabled={b || r.running} onClick={() => x.run(r)}>
      {b || r.running ? '실행 중' : '지금 실행'}
    </button>
  );
}
function Sched({ r, x }: { r: RoutineRow; x: Ctx }) {
  const custom = r.schedule !== r.defaultSchedule;
  return (
    <button type="button" className="tb-rt-sc" title={`${r.schedule} · 눌러서 바꾸기`} aria-label={`${r.label} 일정 ${r.scheduleText}, 바꾸기`} onClick={() => x.edit(r)}>
      <span className="v">{r.scheduleText}</span>
      {custom ? <span className="c">바꿈</span> : null}
      <Icon name="pen" size={16} />
    </button>
  );
}
function Last({ r }: { r: RoutineRow }) {
  if (r.running) {
    return (
      <span className="tb-rt-last">
        <span className="h">
          <Chip s="running" />
          {r.last ? (
            <span className="t">
              지난번 {stOf(r.last.status)[0]} · {when(r.last.startedAt)}
            </span>
          ) : null}
        </span>
      </span>
    );
  }
  if (!r.last) {
    return (
      <span className="tb-rt-last">
        <span className="h">
          <span className="t">아직 실행한 적 없어요</span>
        </span>
      </span>
    );
  }
  const [, lv] = stOf(r.last.status);
  const m = resultText(r.last);
  return (
    <span className={`tb-rt-last is-${lv}`}>
      <span className="h">
        {lv === 'ok' ? (
          <span className="ok">
            <Icon name="check" size={16} />
            성공
          </span>
        ) : (
          <Chip s={r.last.status} />
        )}
        <span className="t">{when(r.last.startedAt)}</span>
      </span>
      {m ? <span className="m">{m}</span> : null}
    </span>
  );
}

function Row({ r, x }: { r: RoutineRow; x: Ctx }) {
  const lv = lvOf(r);
  return (
    <div role="row" className={`tb-rt-r is-${lv}`}>
      <span role="cell" className="tb-rt-n">
        <span className="t">
          {r.label}
          {r.phase2 ? <TbTag>2차 기능</TbTag> : null}
        </span>
        <span className="d">{r.desc}</span>
      </span>
      <span role="cell" className="tb-rt-s">
        <Sched r={r} x={x} />
      </span>
      <span role="cell" className="tb-rt-l">
        <Last r={r} />
      </span>
      <span role="cell" className="tb-rt-nx">
        <span className="p">다음 </span>
        {r.enabled ? (
          <>
            {nextText(r.next)}
            <span className="u">{untilText(r.next)}</span>
          </>
        ) : (
          <span className="off">꺼짐</span>
        )}
      </span>
      <span role="cell" className="tb-rt-on">
        <Switch r={r} x={x} />
      </span>
      <span role="cell" className="tb-rt-a">
        <RunBtn r={r} x={x} />
      </span>
    </div>
  );
}

function Head() {
  return (
    <div className="tb-rt-th" role="row">
      <span role="columnheader">루틴</span>
      <span role="columnheader">일정</span>
      <span role="columnheader">최근 실행</span>
      <span role="columnheader">다음</span>
      <span role="columnheader">켜기</span>
      <span role="columnheader">
        <span className="tb-sr">지금 실행</span>
      </span>
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
const LV_NAME: Record<Lv, string> = { risk: '실패', warn: '일부 실패', run: '실행 중', ok: '정상', idle: '정상', off: '꺼짐' };
function Kpi({ rows, runs }: { rows: RoutineRow[]; runs: Run[] }) {
  const need = rows.filter(needs);
  const on = rows.filter((r) => r.enabled);
  const running = rows.filter((r) => r.enabled && r.running);
  // 할 일 없음도 잘 끝난 것이라 정상에 넣는다
  const cnt = (l: Lv) => rows.filter((r) => (lvOf(r) === 'idle' ? 'ok' : lvOf(r)) === l).length;
  const parts: [Lv, number][] = (['risk', 'warn', 'run', 'ok', 'off'] as Lv[]).map((l) => [l, cnt(l)]);
  const shown = parts.filter(([, v]) => v);
  const soon = on.filter((r) => r.next).sort((a, b) => (a.next ?? '').localeCompare(b.next ?? ''))[0];
  const today = runs.filter((x) => dayName(new Date(x.startedAt)) === '오늘');
  const todayBad = today.filter((x) => x.status === 'failed').length;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">확인할 루틴</p>
      <p className="tb-hero-v">
        {need.length}
        <span className="tb-u">개</span>
      </p>
      <p className="tb-hero-d">
        {need.length ? <TbTag tone="warn">최근 실행이 실패했어요</TbTag> : <TbTag tone="info">모두 잘 돌고 있어요</TbTag>}
      </p>
      <div className="tb-lvbar" role="img" aria-label={shown.map(([k, v]) => `${LV_NAME[k]} ${v}개`).join(', ')}>
        {shown.map(([k, v]) => (
          <i key={k} className={`is-${k}`} style={{ flexGrow: v }} />
        ))}
      </div>
      <p className="tb-lvbar-l">
        {shown.map(([k, v]) => (
          <span key={k}>
            <i className={`is-${k}`} />
            {LV_NAME[k]} {v}
          </span>
        ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>켜진 루틴</dt>
          <dd>
            <span>전체 {rows.length}개 중</span>
            {on.length}개
          </dd>
        </div>
        <div>
          <dt>지금 실행 중</dt>
          <dd>{running.length}개</dd>
        </div>
        <div>
          <dt>다음 실행</dt>
          <dd>
            {soon ? (
              <>
                <span className="tb-rt-kvn">{soon.label}</span>
                {nextText(soon.next)}
              </>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>오늘 실행</dt>
          <dd>
            {todayBad ? <span className="is-down">실패 {todayBad}번</span> : null}
            {today.length}번
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 확인할 루틴 ---------- */
function TopNeed({ rows, x }: { rows: RoutineRow[]; x: Ctx }) {
  const L = rows.filter(needs).sort((a, b) => ORDER.indexOf(lvOf(a)) - ORDER.indexOf(lvOf(b)));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>확인할 루틴</h2>
        <p>{L.length ? `${L.length}개 · 실패하면 본사 관리자에게 알림이 가요` : '없어요'}</p>
      </header>
      {L.length ? (
        <ul className="tb-rt-todo">
          {L.map((r) => (
            <li key={r.key}>
              <Chip s={r.last?.status ?? 'failed'} />
              <div>
                <p className="t">{r.label}</p>
                <p className="d">
                  <span className="tb-nw">{when(r.last?.startedAt ?? null)}</span> · {r.last ? resultText(r.last) || stOf(r.last.status)[0] : ''}
                </p>
              </div>
              <span className="b">
                <button type="button" className="tb-btn is-s tb-btn-text" onClick={() => x.logOf(r)}>
                  기록 보기
                </button>
                <RunBtn r={r} x={x} cls="tb-rt-todo-run" />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="tb-rt-calm">
          <Icon name="check" size={16} />
          <p>켜 둔 루틴은 모두 마지막 실행이 잘 끝났어요. 실패하면 여기에 먼저 보여요.</p>
        </div>
      )}
      <div className="tb-rt-soon">
        <h3>곧 도는 루틴</h3>
        <NextList rows={rows} x={x} n={Math.max(2, 5 - L.length)} />
      </div>
    </div>
  );
}

function soonest(rows: RoutineRow[], n: number) {
  return rows
    .filter((r) => r.enabled && r.next)
    .sort((a, b) => (a.next ?? '').localeCompare(b.next ?? ''))
    .slice(0, n);
}
function NextList({ rows, x, n }: { rows: RoutineRow[]; x: Ctx; n: number }) {
  return (
    <ul className="tb-rt-next">
      {soonest(rows, n).map((r) => (
        <li key={r.key}>
          <span className="tm">
            {nextText(r.next)}
            <span>{untilText(r.next)}</span>
          </span>
          <span className="n">
            <span className="t">{r.label}</span>
            <span className="d">{r.scheduleText}</span>
          </span>
          {r.running ? <Chip s="running" /> : needs(r) ? <Chip s={r.last?.status ?? 'failed'} /> : <span />}
          <button type="button" className="tb-btn is-s tb-btn-text" onClick={() => x.edit(r)}>
            일정
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ---------- 윗부분 오른쪽 B: 곧 도는 루틴 ---------- */
function TopNext({ rows, x }: { rows: RoutineRow[]; x: Ctx }) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>곧 도는 루틴</h2>
        <p>다음 실행이 가까운 순서</p>
      </header>
      <NextList rows={rows} x={x} n={6} />
    </div>
  );
}

/* ---------- 모든 루틴 ---------- */
type Filt = 'all' | 'need' | 'off';
function AllList({ rows, x, mode }: { rows: RoutineRow[]; x: Ctx; mode: string }) {
  const [f, setF] = useState<Filt>('all');
  const nNeed = rows.filter(needs).length;
  const nOff = rows.filter((r) => !r.enabled).length;
  const L = rows.filter((r) => (f === 'need' ? needs(r) : f === 'off' ? !r.enabled : true));
  const sorted = [...L].sort((a, b) => ORDER.indexOf(lvOf(a)) - ORDER.indexOf(lvOf(b)));
  return (
    <TbPanel title="모든 루틴" note="켜고 끄기 · 일정 바꾸기 · 지금 실행">
      <div className="tb-rt-ctl">
        <TbSeg
          label="루틴 거르기"
          value={f}
          onChange={setF}
          items={[
            ['all', `전체 ${rows.length}`],
            ['need', `확인 필요 ${nNeed}`],
            ['off', `꺼짐 ${nOff}`],
          ]}
        />
      </div>
      {!L.length ? (
        <p className="tb-empty">{f === 'need' ? '확인할 루틴이 없어요' : f === 'off' ? '꺼 둔 루틴이 없어요' : '등록된 루틴이 없어요'}</p>
      ) : mode === 'b' ? (
        <div role="table" aria-label="루틴" className="tb-rt-list">
          <Head />
          {sorted.map((r) => (
            <Row key={r.key} r={r} x={x} />
          ))}
        </div>
      ) : (
        <div role="table" aria-label="루틴" className="tb-rt-list">
          <Head />
          {GROUPS.map(([g, name, note]) => {
            const G = L.filter((r) => groupOf(r.key) === g);
            if (!G.length) return null;
            const bad = G.filter(needs).length;
            return (
              <div key={g} role="rowgroup" className="tb-rt-g">
                <div role="row" className="tb-rt-gh">
                  <span role="cell">
                    <b>{name}</b>
                    <span className="c">{G.length}개</span>
                    {bad ? <span className="tb-lv is-risk">확인 {bad}</span> : null}
                    <span className="u">{note}</span>
                  </span>
                </div>
                {G.map((r) => (
                  <Row key={r.key} r={r} x={x} />
                ))}
              </div>
            );
          })}
        </div>
      )}
    </TbPanel>
  );
}

/* ---------- 실행 기록 ---------- */
const PAGE = 20;
function LogRow({ x, name, day }: { x: Run; name: string; day: boolean }) {
  const [, lv] = stOf(x.status);
  const m = resultText(x);
  const d = new Date(x.startedAt);
  return (
    <div role="row" className={`tb-rt-lr is-${lv}`}>
      <span role="cell" className="tm">
        {day ? hm(d) : when(x.startedAt)}
      </span>
      <span role="cell" className="n">
        {name}
        {x.trigger === 'manual' ? <span className="tg">손으로 실행</span> : null}
      </span>
      <span role="cell" className="st">
        <Chip s={x.status} />
      </span>
      <span role="cell" className={`m ${x.error ? 'is-err' : ''}`}>
        {m || '—'}
      </span>
    </div>
  );
}
function Logs({
  rows,
  runs,
  fk,
  setFk,
  reload,
  mode,
}: {
  rows: RoutineRow[];
  runs: Run[] | null;
  fk: string;
  setFk: (k: string) => void;
  reload: () => void;
  mode: string;
}) {
  const [n, setN] = useState(PAGE);
  useEffect(() => setN(PAGE), [fk]);
  const name = (k: string) => rows.find((r) => r.key === k)?.label ?? k;
  const opts: TbOption[] = [{ value: '', label: '전체 루틴' }, ...rows.map((r) => ({ value: r.key, label: r.label }))];
  const L = (runs ?? []).slice(0, n);
  const perDay = new Map<string, number>();
  for (const x of runs ?? []) {
    const k = dayName(new Date(x.startedAt));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const days: [string, Run[]][] = [];
  for (const x of L) {
    const k = dayName(new Date(x.startedAt));
    const last = days[days.length - 1];
    if (last && last[0] === k) last[1].push(x);
    else days.push([k, [x]]);
  }
  const bad = (runs ?? []).filter((x) => x.status === 'failed').length;
  return (
    <TbPanel
      className="tb-rt-logp"
      title="실행 기록"
      note={runs ? `최근 ${runs.length}번${bad ? ` · 실패 ${bad}번` : ''} · 90일이 지나면 지워져요` : undefined}
      actions={
        <>
          <TbSelect label="루틴" value={fk} options={opts} onChange={setFk} searchable />
          <button type="button" className="tb-btn" onClick={reload}>
            <Icon name="refresh" size={16} />
            새로고침
          </button>
        </>
      }
    >
      {!runs ? (
        <SkTable rows={6} cols={5} title={false} card={false} />
      ) : !runs.length ? (
        <p className="tb-empty">{fk ? `${name(fk)} 실행 기록이 없어요` : '실행 기록이 없어요'}</p>
      ) : (
        <div role="table" aria-label="실행 기록" className={`tb-rt-log ${mode === 'b' ? '' : 'is-day'}`}>
          <div role="row" className="tb-rt-lh">
            <span role="columnheader">{mode === 'b' ? '시작' : '시각'}</span>
            <span role="columnheader">루틴</span>
            <span role="columnheader">결과</span>
            <span role="columnheader">내용</span>
          </div>
          {mode === 'b'
            ? L.map((x) => <LogRow key={x.id} x={x} name={name(x.routineKey)} day={false} />)
            : days.map(([d, X]) => (
                <div key={d} role="rowgroup" className="tb-rt-day">
                  <div role="row" className="tb-rt-dh">
                    <span role="cell">
                      <b>{d}</b>
                      <span>{perDay.get(d) ?? X.length}번</span>
                    </span>
                  </div>
                  {X.map((x) => (
                    <LogRow key={x.id} x={x} name={name(x.routineKey)} day />
                  ))}
                </div>
              ))}
          {runs.length > n ? (
            <div className="tb-rt-more">
              <button type="button" className="tb-btn" onClick={() => setN((v) => v + 40)}>
                더 보기 <span>{runs.length - n}번 더</span>
              </button>
            </div>
          ) : null}
        </div>
      )}
    </TbPanel>
  );
}

export function RoutinesN() {
  const top = useOption('rt_top');
  const list = useOption('rt_list');
  const logMode = useOption('rt_log');
  const [rows, setRows] = useState<RoutineRow[] | null>(null);
  const [err, setErr] = useState('');
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [fk, setFk] = useState('');
  const [edit, setEdit] = useState<RoutineRow | null>(null);
  const [ask, setAsk] = useState<RoutineRow | null>(null);
  const [busy, setBusy] = useState('');

  const loadRows = useCallback(() => {
    setErr('');
    api<RoutineRow[]>('routines')
      .then(setRows)
      .catch((e: Error) => {
        setErr(e.message);
        toast(e.message);
      });
  }, []);
  const loadRuns = useCallback(() => {
    setRuns(null);
    api<Run[]>(`routines/runs?limit=80${fk ? `&key=${encodeURIComponent(fk)}` : ''}`)
      .then(setRuns)
      .catch(() => setRuns([]));
  }, [fk]);
  useEffect(loadRows, [loadRows]);
  useEffect(loadRuns, [loadRuns]);
  const reload = () => {
    loadRows();
    loadRuns();
  };

  const patch = async (r: RoutineRow, body: { enabled?: boolean; schedule?: string | null }) => {
    try {
      const n = await api<RoutineRow>(`routines/${r.key}`, { method: 'PATCH', body });
      setRows((L) => (L ?? []).map((y) => (y.key === r.key ? n : y)));
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };
  const runNow = async (r: RoutineRow) => {
    setAsk(null);
    setBusy(r.key);
    try {
      const y = await api<{ status: string; error: string | null }>(`routines/${r.key}/run`, { method: 'POST' });
      toast(y.status === 'failed' ? `${r.label} 실패: ${y.error ?? ''}` : `${r.label} · ${stOf(y.status)[0]}`);
      reload();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const x: Ctx = {
    busy,
    run: setAsk,
    edit: setEdit,
    toggle: (r, on) => {
      void patch(r, { enabled: on }).then((ok) => ok && toast(`${r.label}을 ${on ? '켰어요' : '껐어요'}`));
    },
    logOf: (r) => {
      setFk(r.key);
      setTimeout(() => document.getElementById('tb-rt-logs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
    },
  };

  const sorted = useMemo(() => rows ?? [], [rows]);

  let body: ReactNode;
  if (err && !rows) {
    body = (
      <TbPanel>
        <div className="tb-rt-none">
          <p>루틴을 불러오지 못했어요. {err}</p>
          <button type="button" className="tb-btn" onClick={loadRows}>
            다시 불러오기
          </button>
        </div>
      </TbPanel>
    );
  } else if (!rows) {
    body = (
      <SkWrap label="루틴을 불러오는 중" className="sk-page">
        <SkKpis n={3} />
        <SkTable rows={8} cols={5} />
      </SkWrap>
    );
  } else {
    body = (
      <>
        <TbPanel className="tb-hero tb-rt-hero">
          <Kpi rows={sorted} runs={runs ?? []} />
          {top === 'b' ? <TopNext rows={sorted} x={x} /> : <TopNeed rows={sorted} x={x} />}
        </TbPanel>
        <AllList rows={sorted} x={x} mode={list} />
        <div id="tb-rt-logs" className="tb-rt-anchor">
          <Logs rows={sorted} runs={runs} fk={fk} setFk={setFk} reload={reload} mode={logMode} />
        </div>
        <p className="tb-foot">
          시각은 한국 시간이에요. 수집 루틴은 작업을 만들어 두고, 실제 수집은 작업 처리기가 이어서 해요. 실패하면 본사 관리자에게 알림이 가요(계속 실패해도 한 번).
        </p>
      </>
    );
  }

  return (
    <>
      <div className="tb-stack tb-rt">{body}</div>
      {edit ? (
        <ScheduleDialog
          r={edit}
          onClose={() => setEdit(null)}
          onSave={async (s) => {
            if (await patch(edit, { schedule: s })) {
              toast(s === null ? '기본 일정으로 되돌렸어요' : '일정을 바꿨어요');
              setEdit(null);
            }
          }}
        />
      ) : null}
      {ask ? <RunDialog r={ask} onClose={() => setAsk(null)} onRun={() => void runNow(ask)} /> : null}
    </>
  );
}
