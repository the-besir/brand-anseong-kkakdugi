import { storeShort } from '@/design/brand';
import { CKIND, kstToday, md, type Detail, type NoticeRow, type Req } from '../notice-lib';

/* =====================================================================
 * 점주 소통 2차 계산: 공지 · 협의 · 동의서마다 "다 받았나, 지금 할 일은 무엇인가"와
 * 점주 요청의 "답이 필요한 것부터" 순서를 정한다. 화면은 이 값만 그린다.
 * ===================================================================== */

export type Tab = 'list' | 'req';
export const TABS = [
  ['list', '공지 · 협의'],
  ['req', '점주 요청'],
] as const;
export const isTab = (v: string): v is Tab => v === 'list' || v === 'req';

/** 상태 이름표 색. 색은 뜻이 있을 때만: 위험(빨강) · 주의(주황) · 끝남(초록), 나머지 회색 */
export type Tone = '' | 'ok' | 'warn' | 'risk';

const DAY = 86400000;
/** 오늘(한국 시간)부터 그날까지 남은 날. 지났으면 음수 */
export const daysTo = (ymd: string, today = kstToday()) => Math.round((Date.parse(`${ymd.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
export const dLabel = (left: number) => (left === 0 ? '오늘 마감' : left > 0 ? `D-${left}` : `${-left}일 지남`);

/** 종류 이름: 공지 · 필수품목 협의 · 판촉 동의 … */
export const kindOf = (n: Pick<NoticeRow, 'type' | 'consentKind'>) =>
  n.type === 'GENERAL' ? '공지' : n.type === 'NEGOTIATION' ? '필수품목 협의' : n.consentKind ? CKIND[n.consentKind] : '동의서';
/** 매장 판 머리글처럼 좁은 곳에 쓰는 짧은 종류 이름 */
export const kindShort = (n: Pick<NoticeRow, 'type' | 'consentKind'>) =>
  n.type === 'GENERAL'
    ? '공지'
    : n.type === 'NEGOTIATION'
      ? '협의'
      : ({ ACCOUNT: '계정 동의', AD: '광고 동의', PROMO: '판촉 동의', ETC: '기타 동의' } as const)[n.consentKind ?? 'ETC'];

export type Act = 'remind' | 'result' | 'open';
export interface NItem {
  n: NoticeRow;
  kind: string;
  /** 응답한 곳 (공지 · 협의 = 확인, 동의서 = 서명) */
  done: number;
  /** 동의하지 않은 곳 (동의서만) */
  no: number;
  total: number;
  verb: '확인' | '서명';
  /** 광고 50% · 판촉 70% 기준이 있는 동의서: 가맹점 기준 값 */
  bar: { done: number; no: number; total: number; need: number | null };
  left: number | null;
  /** 진행 중이고 아직 다 받지 못함 → 챙길 일 */
  pending: boolean;
  tone: Tone;
  stage: string;
  say: string;
  act: Act | null;
  actLabel: string;
  rank: number;
}

export function itemOf(n: NoticeRow, today = kstToday()): NItem {
  const kind = kindOf(n);
  const left = n.endsAt ? daysTo(n.endsAt, today) : null;
  const sent = daysTo(n.createdAt.slice(0, 10), today) * -1;
  const consent = n.type === 'CONSENT';
  const done = consent ? n.agreed : n.responded;
  const no = consent ? n.disagreed : 0;
  const total = n.targetCount;
  const c = n.consent;
  const need = c?.need ?? null;
  const bar = need != null && c ? { done: c.agreed, no: 0, total: c.franchise, need } : { done, no, total, need: null };
  const wait = Math.max(0, total - done - no);
  const it: NItem = { n, kind, done, no, total, verb: consent ? '서명' : '확인', bar, left, pending: false, tone: '', stage: '', say: '', act: null, actLabel: '', rank: 9 };
  const soon = left != null && left >= 0 && left <= 3;
  const set = (p: Partial<NItem>) => Object.assign(it, p);

  if (n.status === 'void') return set({ stage: '무효', say: '재발행해서 무효로 바꿨어요. 기록만 남아 있어요' });

  if (consent) {
    if (n.status === 'closed')
      return set(
        need != null && c && !c.ok
          ? { stage: '기준 미달 마감', tone: 'risk', say: `가맹점 ${Math.round(c.pct * 100)}%만 동의해 마감했어요` }
          : { stage: '마감', tone: 'ok', say: `${n.agreed}곳이 서명했어요${no ? ` · 동의하지 않음 ${no}곳` : ''}` },
      );
    if (left != null && left < 0)
      return set({
        pending: true,
        stage: '마감 지남',
        tone: 'warn',
        say: `마감이 ${-left}일 지났어요. ${wait ? `${wait}곳은 답이 없어요` : '서명 현황을 정리해 주세요'}`,
        act: 'open',
        actLabel: '현황 보기',
        rank: 2,
      });
    if (need != null && c && !c.ok)
      return set({
        pending: true,
        stage: '기준 미달',
        tone: soon ? 'risk' : 'warn',
        say: `기준 ${Math.round(need * 100)}%까지 가맹점 ${c.short}곳이 더 동의해야 해요`,
        act: 'remind',
        actLabel: '다시 알리기',
        rank: soon ? 0 : 1,
      });
    if (wait > 0)
      return set({
        pending: true,
        stage: '서명 받는 중',
        tone: soon ? 'warn' : '',
        say: `${wait}곳이 아직 답하지 않았어요${no ? ` · 동의하지 않음 ${no}곳` : ''}`,
        act: 'remind',
        actLabel: '다시 알리기',
        rank: soon ? 1 : 3,
      });
    return set({ stage: '다 받았어요', tone: 'ok', say: `${n.agreed}곳 모두 서명했어요` });
  }

  if (n.type === 'NEGOTIATION') {
    if (n.status === 'closed') return set({ stage: '결과 통지 완료', tone: 'ok', say: `의견 ${n.opinions}건을 받고 결과를 알렸어요` });
    if (left != null && left < 0)
      return set({
        pending: true,
        stage: '결과 통지 차례',
        tone: 'risk',
        say: '협의 기간이 끝났어요. 의견별 본사 입장과 결정을 알려 주세요',
        act: 'result',
        actLabel: '결과 통지 쓰기',
        rank: 0,
      });
    return set({
      pending: true,
      stage: '의견 받는 중',
      tone: soon ? 'warn' : '',
      say: `의견 ${n.opinions}건 받음${wait ? ` · ${wait}곳이 아직 안 봤어요` : ''}`,
      act: 'open',
      actLabel: '의견 보기',
      rank: soon ? 1 : 3,
    });
  }

  if (n.status === 'closed') return set({ stage: '닫음', say: `${done}/${total}곳이 확인했어요` });
  if (wait > 0)
    return set({
      pending: true,
      stage: '확인 받는 중',
      tone: sent >= 3 && done / Math.max(1, total) < 0.8 ? 'warn' : '',
      say: `${wait}곳이 아직 안 봤어요 · 보낸 지 ${sent ? `${sent}일` : '오늘'}`,
      act: 'remind',
      actLabel: '다시 알리기',
      rank: sent >= 3 && done / Math.max(1, total) < 0.8 ? 2 : 4,
    });
  return set({ stage: '모두 봤어요', tone: 'ok', say: `${total}곳 모두 확인했어요` });
}

const toneRank: Record<Tone, number> = { risk: 0, warn: 1, '': 2, ok: 3 };
export function listModel(rows: NoticeRow[], details: Record<string, Detail>, today = kstToday()) {
  const items = rows.map((n) => itemOf(n, today));
  const todo = items
    .filter((x) => x.pending)
    .sort((a, b) => a.rank - b.rank || toneRank[a.tone] - toneRank[b.tone] || (a.left ?? 999) - (b.left ?? 999) || b.total - b.done - (a.total - a.done));
  const live = items.filter((x) => x.n.status === 'active');
  const soon = todo.filter((x) => x.left != null && x.left >= 0 && x.left <= 3).length;
  const risk = todo.filter((x) => x.tone === 'risk').length;
  const gen = todo.filter((x) => x.n.type !== 'CONSENT');
  // 공지를 안 본 매장: 상세(매장별)를 읽었으면 겹치지 않게 세고, 아니면 건마다 더한다
  const unread = new Set<string>();
  let readKnown = true;
  for (const x of gen) {
    const d = details[x.n.id];
    if (!d) {
      readKnown = false;
      continue;
    }
    for (const s of d.stores) if (s.target && !s.readAt) unread.add(s.id);
  }
  const cons = todo.filter((x) => x.n.type === 'CONSENT');
  const neg = live.filter((x) => x.n.type === 'NEGOTIATION');
  return {
    items,
    todo,
    live,
    soon,
    risk,
    gen: gen.filter((x) => x.n.type === 'GENERAL').length,
    unreadStores: readKnown ? unread.size : gen.reduce((a, x) => a + x.total - x.done, 0),
    readKnown,
    cons: cons.length,
    consShort: cons.filter((x) => x.stage === '기준 미달').length,
    consWait: cons.reduce((a, x) => a + Math.max(0, x.total - x.done - x.no), 0),
    neg: neg.length,
    negOps: neg.reduce((a, x) => a + x.n.opinions, 0),
  };
}
export type ListM = ReturnType<typeof listModel>;

/** 매장 판: 진행 중인 공지 · 동의서마다 매장이 답했는지 (상세를 읽은 것만) */
export type Mark = 'ok' | 'no' | 'wait' | 'off';
export function boardModel(todo: NItem[], details: Record<string, Detail>) {
  const cols = todo.filter((x) => details[x.n.id]);
  const byStore = new Map<string, { id: string; name: string; marks: Mark[]; wait: number }>();
  cols.forEach((x, ci) => {
    for (const s of details[x.n.id].stores) {
      let row = byStore.get(s.id);
      if (!row) {
        row = { id: s.id, name: storeShort(s.name), marks: Array(cols.length).fill('off'), wait: 0 };
        byStore.set(s.id, row);
      }
      if (!s.target) continue;
      const m: Mark = x.n.type === 'CONSENT' ? (s.agreedAt ? 'ok' : s.disagreedAt ? 'no' : 'wait') : s.readAt ? 'ok' : 'wait';
      row.marks[ci] = m;
      if (m === 'wait') row.wait++;
    }
  });
  const rows = [...byStore.values()].filter((r) => r.marks.some((m) => m !== 'off')).sort((a, b) => b.wait - a.wait || a.name.localeCompare(b.name, 'ko'));
  return { cols, rows };
}

/* ---------- 점주 요청 ---------- */
export type Grp = 'need' | 'doing' | 'done';
export const GRP: Record<Grp, [string, Tone]> = { need: ['답 필요', 'warn'], doing: ['처리 중', ''], done: ['끝남', 'ok'] };
export const grpOf = (r: Req): Grp => (r.status === 'done' ? 'done' : r.status === 'doing' || r.answer ? 'doing' : 'need');
const H = 3600000;
/** 기다린 시간: 3시간째 · 2일째 */
export const waitLabel = (iso: string, now = Date.now()) => {
  const h = Math.max(0, Math.floor((now - Date.parse(iso)) / H));
  return h < 1 ? '방금' : h < 24 ? `${h}시간째` : `${Math.floor(h / 24)}일째`;
};
/** 지난 때: 3시간 전 · 2일 전 · 12/3 */
export const agoLabel = (iso: string, now = Date.now()) => {
  const ms = now - Date.parse(iso);
  if (ms < 0) return '오늘';
  const h = Math.floor(ms / H);
  return h < 1 ? '방금' : h < 24 ? `${h}시간 전` : h < 24 * 7 ? `${Math.floor(h / 24)}일 전` : md(iso.slice(0, 10));
};
export const hoursSince = (iso: string, now = Date.now()) => (now - Date.parse(iso)) / H;

export function reqModel(reqs: Req[], now = Date.now()) {
  const need = reqs.filter((r) => grpOf(r) === 'need').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const doing = reqs.filter((r) => grpOf(r) === 'doing').sort((a, b) => (a.answeredAt ?? a.createdAt).localeCompare(b.answeredAt ?? b.createdAt));
  const done = reqs.filter((r) => grpOf(r) === 'done').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const answered = reqs.filter((r) => r.answeredAt);
  const firstH = answered.length ? answered.reduce((a, r) => a + Math.max(0, Date.parse(r.answeredAt!) - Date.parse(r.createdAt)), 0) / answered.length / H : null;
  const weekDone = done.filter((r) => now - Date.parse(r.answeredAt ?? r.createdAt) <= 7 * 24 * H).length;
  const kinds = new Map<string, Record<Grp, number>>();
  for (const r of reqs) {
    const k = kinds.get(r.kind) ?? { need: 0, doing: 0, done: 0 };
    k[grpOf(r)]++;
    kinds.set(r.kind, k);
  }
  const kindRows = [...kinds.entries()]
    .map(([k, v]) => ({ k, ...v, all: v.need + v.doing + v.done }))
    .sort((a, b) => b.need - a.need || b.all - a.all || a.k.localeCompare(b.k, 'ko'));
  const oldest = need[0] ?? null;
  return { need, doing, done, ordered: [...need, ...doing, ...done], firstH, weekDone, kindRows, oldest };
}
export type ReqM = ReturnType<typeof reqModel>;
export const hLabel = (h: number | null) => (h == null ? '—' : h < 1 ? '1시간 안' : h < 48 ? `${Math.round(h)}시간` : `${Math.round(h / 24)}일`);
