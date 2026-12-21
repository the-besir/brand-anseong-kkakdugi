/* =====================================================================
 * 가맹 개설 2차 계산: 화면 부품이 같이 쓰는 값 (그리기 없음)
 *   - 단계 묶음: 창업 문의(문의 · 상담 · 상권 검토) → 숙려 기간(정보공개서 제공) → 오픈 준비(계약 · 공사 · 교육) → 오픈 · 보류
 *   - 남은 날: 숙려 기간은 계약 가능일까지, 오픈 준비는 오픈 목표일까지, 새 문의는 받은 지 며칠째
 *   - 챙길 일: 위 날짜와 서버 경고(인근 가맹점 현황 문서 등)로 만든 할 일, 급한 순
 * 데이터는 옛 화면과 같은 api/v1/leads · leads/summary · leads/meta · leads/:id 만 쓴다.
 * ===================================================================== */
import { addDays, dDiff, dLabel, kstToday, kstYmd, type Brief, type Full, type LeadStage, type Meta, type Summary } from '../lead';

/** 옛 화면의 단계 칩과 같은 값 · 같은 순서 (주소 ?tab=): 진행 중 · 단계 아홉 · 전체 */
export type Tab = 'act' | 'all' | LeadStage;
export const isTab = (v: string, meta: Meta): v is Tab => v === 'act' || v === 'all' || meta.stages.some((s) => s.key === v);

export type Tone = '' | 'ok' | 'warn' | 'risk';
export type PhaseKey = 'lead' | 'wait' | 'prep' | 'done';
export const PHASES: { k: PhaseKey; label: string; short: string; note: string; stages: LeadStage[] }[] = [
  { k: 'lead', label: '창업 문의', short: '창업 문의', note: '먼저 들어온 순', stages: ['INQUIRY', 'CONSULTING', 'SITE_REVIEW'] },
  { k: 'wait', label: '정보공개서 숙려 기간', short: '숙려 기간', note: '정보공개서를 준 날부터 14일(자문을 받으면 7일)이 지나야 계약해요', stages: ['DISCLOSED'] },
  { k: 'prep', label: '오픈 준비', short: '오픈 준비', note: '오픈 목표일이 가까운 순', stages: ['CONTRACTED', 'PREPARING', 'TRAINING'] },
  { k: 'done', label: '오픈 · 보류', short: '오픈 · 보류', note: '오픈한 곳과 잠시 멈춘 문의', stages: ['OPENED', 'ON_HOLD'] },
];
export const phaseOf = (s: LeadStage) => PHASES.find((p) => p.stages.includes(s))!;

/** 진행 중 = 오픈 · 보류 빼고 (옛 화면 · 서버 'act' 와 같음) */
export const isActive = (s: LeadStage) => s !== 'OPENED' && s !== 'ON_HOLD';
export const inTab = (l: Brief, tab: Tab) => (tab === 'all' ? true : tab === 'act' ? isActive(l.stage) : l.stage === tab);

/* ---------- 날짜 ---------- */
export const today = () => kstToday();
/** ISO 시각 → 오늘까지 지난 날 (0 = 오늘) */
export const ago = (iso: string) => dDiff(kstYmd(iso), today());
/** 날짜(YYYY-MM-DD)까지 남은 날 (0 = 오늘, 음수 = 지남) */
export const left = (ymd: string) => dDiff(today(), ymd);
/** 남은 날 글자: D-4 · 오늘 · 2일 지남 */
export const dTxt = (n: number) => (n > 0 ? `D-${n}` : n === 0 ? '오늘' : `${-n}일 지남`);
export const agoTxt = (n: number) => (n <= 0 ? '오늘' : `${n}일 전`);

/* ---------- 오픈 준비 체크리스트 ---------- */
/** 체크리스트 값: 서버는 번호('0' ~ '11')로 저장한다. 데모 데이터는 항목 글자로 오기도 해서 둘 다 읽는다 */
export function checkNorm(ck: Record<string, boolean> | null | undefined, meta: Meta): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  meta.checklist.forEach((c, i) => {
    out[String(i)] = !!(ck?.[String(i)] ?? ck?.[c]);
  });
  return out;
}
/** 아직 안 한 첫 준비 항목 */
export const nextCheck = (f: Full | undefined, meta: Meta) => {
  if (!f) return null;
  const ck = checkNorm(f.checklist, meta);
  const i = meta.checklist.findIndex((_, k) => !ck[String(k)]);
  return i < 0 ? null : meta.checklist[i];
};

/* ---------- 숙려 기간: 준 날 → 계약 가능일 ---------- */
export interface Wait {
  okFrom: string;
  left: number;
  /** 7 또는 14 (상세를 못 읽으면 14) */
  days: number;
  /** 정보공개서 준 날 */
  from: string;
  /** 지난 날 (0 ~ days) */
  passed: number;
}
export function waitOf(l: Brief, f?: Full): Wait | null {
  const co = l.coolingOff;
  if (!co) return null;
  const days = f ? (f.advised ? 7 : 14) : 14;
  const from = f?.disclosedAt ?? addDays(co.okFrom, -days);
  return { okFrom: co.okFrom, left: co.left, days, from, passed: Math.max(0, Math.min(days, days - co.left)) };
}

/* ---------- 챙길 일: 날짜가 걸린 일 · 서버 경고, 급한 순 ---------- */
export interface Todo {
  l: Brief;
  /** 정렬 값: 작을수록 급함 */
  d: number;
  /** 왼쪽 큰 글자 (D-4 · 가능 · 3일째) */
  due: string;
  /** 큰 글자 아래 날짜 */
  at: string;
  tone: Tone;
  t: string;
  s: string;
  /** 숙려 기간이 끝나 계약서를 바로 만들 수 있는 문의 */
  contract?: boolean;
}
export function todosOf(rows: Brief[], full: Record<string, Full>, meta: Meta): Todo[] {
  const out: Todo[] = [];
  for (const l of rows) {
    const f = full[l.id];
    if (l.stage === 'DISCLOSED' && l.coolingOff) {
      const co = l.coolingOff;
      if (co.left <= 0)
        out.push({ l, d: -2, due: '가능', at: dLabel(co.okFrom), tone: 'ok', t: `${l.name} · 숙려 기간이 끝났어요`, s: `${dLabel(co.okFrom)}부터 계약할 수 있어요 · 가맹계약서를 보내요`, contract: true });
      else
        out.push({ l, d: co.left, due: dTxt(co.left), at: dLabel(co.okFrom), tone: co.left <= 7 ? 'warn' : '', t: `${l.name} · 계약 가능까지 ${co.left}일`, s: `${dLabel(co.okFrom)}부터 계약 · 가맹금을 받을 수 있어요` });
    }
    if (f?.disclosedAt && !f.nearbyDoc && isActive(l.stage))
      out.push({ l, d: -3, due: '지금', at: '서류', tone: 'risk', t: `${l.name} · 인근 가맹점 현황 문서를 아직 안 줬어요`, s: '정보공개서와 함께 줘야 해요. 주고 나서 문의에 표시해 주세요' });
    if (['CONTRACTED', 'PREPARING', 'TRAINING'].includes(l.stage) && l.openTarget) {
      const n = left(l.openTarget);
      const done = l.checklistDone ?? 0;
      const rest = l.checklistTotal - done;
      const nx = nextCheck(f, meta);
      out.push({
        l,
        d: n,
        due: dTxt(n),
        at: dLabel(l.openTarget),
        tone: n < 0 ? 'risk' : n <= 30 && rest > 0 ? 'warn' : '',
        t: n < 0 ? `${l.name} · 오픈 목표일이 지났어요` : `${l.name} · 오픈까지 ${n}일`,
        s: `오픈 준비 ${done}/${l.checklistTotal}${rest ? ` · 남은 준비 ${rest}개` : ' · 준비 끝'}${nx ? ` · 다음: ${nx}` : ''}`,
      });
    }
    if (l.stage === 'INQUIRY') {
      const n = ago(l.createdAt);
      out.push({ l, d: 1 - n, due: n ? `${n}일째` : '오늘', at: `문의 ${dLabel(kstYmd(l.createdAt))}`, tone: n >= 2 ? 'warn' : '', t: n ? `${l.name} · 문의 받은 지 ${n}일째` : `${l.name} · 오늘 들어온 문의`, s: l.next });
    }
    if ((l.stage === 'CONSULTING' || l.stage === 'SITE_REVIEW') && ago(l.updatedAt) >= 7) {
      const n = ago(l.updatedAt);
      out.push({ l, d: 7 - n, due: `${n}일째`, at: '기록 없음', tone: 'warn', t: `${l.name} · ${n}일째 기록이 없어요`, s: l.next });
    }
  }
  // 위험 → 지금 가능 → 곧 → 나머지, 같은 무게면 남은 날이 짧은 순
  const w: Record<Tone, number> = { risk: 0, ok: 1, warn: 2, '': 3 };
  return out.sort((a, b) => w[a.tone] - w[b.tone] || a.d - b.d);
}

/* ---------- 화면 전체 값 ---------- */
export function model(all: Brief[], sum: Summary | null, full: Record<string, Full>, meta: Meta) {
  const by = new Map<LeadStage, Brief[]>();
  for (const s of meta.stages) by.set(s.key, []);
  for (const l of all) by.get(l.stage)?.push(l);
  const n = (s: LeadStage) => sum?.byStage[s] ?? by.get(s)?.length ?? 0;
  const act = all.filter((l) => isActive(l.stage));
  const todos = todosOf(act, full, meta);
  const waits = by.get('DISCLOSED') ?? [];
  const opening = act.filter((l) => phaseOf(l.stage).k === 'prep');
  const nearOpen = opening
    .filter((l) => l.openTarget)
    .map((l) => ({ l, n: left(l.openTarget!) }))
    .sort((a, b) => a.n - b.n)[0];
  return {
    all,
    act,
    by,
    n,
    total: all.length,
    active: sum?.active ?? act.length,
    newThisMonth: sum?.newThisMonth ?? 0,
    waiting: sum?.waiting ?? waits.length,
    opening: sum?.opening ?? opening.length,
    hold: n('ON_HOLD'),
    opened: n('OPENED'),
    waitOk: waits.filter((l) => (l.coolingOff?.left ?? 1) <= 0).length,
    nearOpen,
    todos,
    urgent: todos.filter((t) => t.tone).length,
    max: Math.max(1, ...meta.stages.map((s) => n(s.key))),
  };
}
export type M = ReturnType<typeof model>;

/** 한 단계 안 정렬: 숙려는 계약 가능일 순, 오픈 준비는 오픈 목표일 순, 나머지는 먼저 들어온 순 */
export function sortIn(rows: Brief[]) {
  const key = (l: Brief) =>
    l.coolingOff ? `0${String(l.coolingOff.left + 1000).padStart(5, '0')}` : l.openTarget && phaseOf(l.stage).k === 'prep' ? `1${l.openTarget}` : `2${l.createdAt}`;
  return [...rows].sort((a, b) => a.stageIndex - b.stageIndex || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}
