/* =====================================================================
 * 계약서 2차 계산: 화면 부품이 같이 쓰는 값 (그리기 없음)
 *   - 서명 차례: 본사(갑)만 남았나 · 상대가 남았나 · 열어 봤나
 *   - 서명 기한: 서명 요청을 시작한 날 + 14일 (상세의 기록에서 읽는다)
 *   - 가맹계약 만료: 매장의 계약 만료일까지 남은 날 → 통지 기간(만료 180~90일 전)으로 구간을 나눈다
 * 데이터는 옛 화면과 같은 api/v1/contracts · stores 만 쓴다.
 * ===================================================================== */
import { storeShort } from '@/design/brand';
import type { CStore } from '../contract-form';
import { TEMPLATES, daysBetween, type CKind, type Contract, type Signer, type TplKey } from '../doc';

/** 서명 기한: 서명 요청을 시작하고 이 날수가 지나면 서버가 '만료'로 바꾼다 (서버 기록: '서명 기한(14일)이 지나 만료') */
export const SIGN_DAYS = 14;
/** 카카오 알림톡(솔라피) 연결 전. 옛 화면과 같은 값 */
export const KAKAO_READY = false;

export type Tab = CKind | 'expiry';
/** 옛 화면과 같은 탭 · 같은 키 (주소 ?tab=) */
export const TABS: readonly (readonly [Tab, string])[] = [
  ['가맹', '가맹점 계약서'],
  ['본사', '본사 계약서'],
  ['기타', '기타 계약서'],
  ['expiry', '가맹계약 만료 현황'],
];
export const isTab = (v: string): v is Tab => TABS.some(([k]) => k === v);
export const tabOf = (c: Contract) => (c.kind === '보관' ? c.category : c.kind);

export type Tone = '' | 'ok' | 'warn' | 'risk' | 'info';

/* ---------- 계약서 한 건의 상태 (화면에 보이는 이름) ---------- */
export type St = 'hq' | 'wait' | 'draft' | 'done' | 'lapsed' | 'reject' | 'void' | 'paper';
export const ST: Record<St, [string, Tone]> = {
  hq: ['본사 차례', 'warn'],
  wait: ['서명 대기', 'info'],
  draft: ['작성 중', ''],
  done: ['완료', ''],
  lapsed: ['기한 지남', 'risk'],
  reject: ['거절', 'risk'],
  void: ['폐기', ''],
  paper: ['보관', ''],
};
/** 목록 순서: 진행 중 → 끝난 것 */
export const ST_ORDER: Record<St, number> = { hq: 0, wait: 1, draft: 2, lapsed: 3, reject: 3, done: 4, void: 5, paper: 6 };

export interface Turn {
  /** hq: 본사만 남음 · both: 상대와 본사 모두 남음 · them: 상대만 남음 · none: 모두 서명 */
  kind: 'hq' | 'both' | 'them' | 'none';
  /** 아직 서명하지 않은 상대 (갑 빼고) */
  left: Signer[];
  /** 그중 열어 본 사람 */
  seen: Signer[];
  hqLeft: boolean;
  signed: number;
}
export function turnOf(c: Contract): Turn {
  const hq = c.signers.find((s) => s.role === '갑');
  const left = c.signers.filter((s) => s.role !== '갑' && s.status !== '서명');
  const hqLeft = !!hq && hq.status !== '서명';
  const kind = hqLeft && !left.length ? 'hq' : hqLeft ? 'both' : left.length ? 'them' : 'none';
  return { kind, left, seen: left.filter((s) => s.status === '열람'), hqLeft, signed: c.signers.filter((s) => s.status === '서명').length };
}

export function stOf(c: Contract): St {
  if (c.kind === '보관') return 'paper';
  switch (c.status) {
    case '서명대기':
      return turnOf(c).kind === 'hq' ? 'hq' : 'wait';
    case '완료':
      return 'done';
    case '만료':
      return 'lapsed';
    case '거절':
      return 'reject';
    case '폐기':
      return 'void';
    default:
      return 'draft';
  }
}

/** 서명자 이름: 본사(갑)는 회사 이름 대신 '본사' */
export const who = (s: Signer) => (s.role === '갑' ? '본사' : s.name || s.role);
/** 문장에 넣는 이름: '황준서 님' · '본사' */
export const names = (ss: Signer[]) => ss.map((s) => (s.role === '갑' ? '본사' : `${s.name || s.role} 님`)).join(' · ');

/* ---------- 제목 "양식 - 상대"를 나눈다 ---------- */
const DOC_NAME: Record<TplKey, string> = {
  franchise: '가맹계약서',
  disclosure: '정보공개서 제공 확인서',
  nda: '비밀유지 서약서',
  blank: '',
};
/** who = 큰 글자(매장 · 상대 이름), doc = 작은 글자(양식 이름) */
export function nameOf(c: Contract): { who: string; doc: string } {
  const i = c.title.lastIndexOf(' - ');
  const head = i > 0 ? c.title.slice(0, i) : c.title;
  const tail = i > 0 ? c.title.slice(i + 3) : '';
  const extra = head.match(/\(([^)]+)\)\s*$/)?.[1];
  const base = c.tpl && DOC_NAME[c.tpl] ? DOC_NAME[c.tpl] : head;
  const doc = extra && base !== head ? `${base} (${extra})` : base;
  const w = c.storeName ? storeShort(c.storeName) : tail ? storeShort(tail) : '';
  return w ? { who: w, doc } : { who: doc, doc: '' };
}

/* ---------- 날짜 ---------- */
const KST = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });
export const ymdOf = (iso: string) => KST.format(new Date(iso));
/** 2027-02-28 → 2027.02.28 */
export const dot = (d?: string | null) => (d ? d.replace(/-/g, '.') : '');
/** 남은 날: D-71 · 오늘 · 233일 지남 */
export const dday = (d: number) => (d > 0 ? `D-${d}` : d === 0 ? '오늘' : `${-d}일 지남`);

/** 서명 요청을 시작한 날 (상세 기록에서). 목록만 있으면 모른다 */
export function sentOf(c: Contract): string | null {
  const e = (c.audit ?? []).filter((a) => a.ev.startsWith('서명 요청 시작')).pop();
  return e ? ymdOf(e.at) : null;
}

/* ---------- 계약서 탭 한 장의 계산 ---------- */
export interface Row {
  c: Contract;
  /** 상세까지 읽은 것 (없으면 c) */
  f: Contract;
  st: St;
  t: Turn;
  n: { who: string; doc: string };
  /** 서명 요청을 보낸 지 며칠 */
  sentAgo: number | null;
  /** 서명 기한까지 남은 날 */
  signLeft: number | null;
  /** 계약 만료까지 남은 날 (완료된 계약서) */
  endLeft: number | null;
}
export function rowsOf(list: Contract[], full: Record<string, Contract>, td: string): Row[] {
  return list.map((c) => {
    const f = (c.id && full[c.id]) || c;
    const st = stOf(c);
    const sent = st === 'hq' || st === 'wait' ? sentOf(f) : null;
    const sentAgo = sent ? daysBetween(sent, td) : null;
    return {
      c,
      f,
      st,
      t: turnOf(c),
      n: nameOf(c),
      sentAgo,
      signLeft: sentAgo == null ? null : SIGN_DAYS - sentAgo,
      endLeft: st === 'done' && c.endDate ? daysBetween(td, c.endDate) : null,
    };
  });
}
/** 목록 순서: 진행 중(기한 가까운 순) → 작성 중 → 끝난 것. 완료는 만료가 가까운 순 */
export function sortRows(rows: Row[]): Row[] {
  const big = 1e9;
  return [...rows].sort((a, b) => {
    const o = ST_ORDER[a.st] - ST_ORDER[b.st];
    if (o) return o;
    if (a.st === 'hq' || a.st === 'wait') return (a.signLeft ?? big) - (b.signLeft ?? big);
    if (a.st === 'done' && (a.endLeft != null || b.endLeft != null)) return (a.endLeft ?? big) - (b.endLeft ?? big);
    return (b.c.updatedAt ?? '').localeCompare(a.c.updatedAt ?? '');
  });
}

export function docModel(list: Contract[], full: Record<string, Contract>, td: string) {
  const rows = sortRows(rowsOf(list, full, td));
  const of = (...s: St[]) => rows.filter((r) => s.includes(r.st));
  const ym = td.slice(0, 7);
  return {
    rows,
    hq: of('hq'),
    wait: of('wait'),
    live: of('hq', 'wait'),
    draft: of('draft'),
    done: of('done'),
    doneMonth: of('done').filter((r) => r.c.updatedAt && ymdOf(r.c.updatedAt).startsWith(ym)).length,
    ended: of('lapsed', 'reject', 'void'),
    seen: of('hq', 'wait').filter((r) => r.t.seen.length).length,
  };
}
export type DocM = ReturnType<typeof docModel>;

/* ---------- 할 일: 진행 중인 계약서마다 지금 할 일 하나 ---------- */
export type ActKind = 'sign' | 'send' | 'start' | 'redo' | 'open';
export interface Todo {
  r: Row;
  tag: [string, Tone];
  /** 지금 상태 한 문장 */
  text: string;
  /** 덧붙이는 사정 (보낸 날 · 열어 봤나 · 경고) */
  sub: string;
  /** sub 가 경고인가 (숙려 기간 같은) */
  subWarn: boolean;
  /** 오른쪽 작은 글자 (서명 기한) */
  due: string;
  dueTone: Tone;
  act: [ActKind, string];
  /** 먼저 볼 순서 (작을수록 위) */
  pri: number;
}
const dueOf = (r: Row): [string, Tone] =>
  r.signLeft == null ? ['', ''] : [r.signLeft <= 0 ? '오늘 기한' : `기한 D-${r.signLeft}`, r.signLeft <= 3 ? 'risk' : ''];
export const sentText = (r: Row) => (r.sentAgo == null ? '' : r.sentAgo === 0 ? '오늘 보냄' : `보낸 지 ${r.sentAgo}일`);
/** 끝나 가는 계약도 할 일에 넣을 남은 날 (가맹계약 통지 기간과 같은 180일) */
export const END_SOON = 180;
/**
 * 할 일 목록. ends: 서명이 끝난 계약 중 만료가 END_SOON 일 안인 것도 넣는다.
 * 가맹점 탭은 매장 계약 만료를 '곧 만료되는 가맹계약' 판에서 따로 보여 주므로 넣지 않는다 (같은 매장이 두 번 보이지 않게)
 */
export function todosOf(m: DocM, ends = false): Todo[] {
  const out: Todo[] = [];
  for (const r of m.rows) {
    const [due, dueTone] = dueOf(r);
    const base = { r, due, dueTone, subWarn: false };
    if (r.st === 'hq') {
      const signed = r.c.signers.filter((s) => s.role !== '갑' && s.status === '서명');
      out.push({
        ...base,
        tag: ST.hq,
        text: signed.length ? `${names(signed)}은 서명했어요. 본사 서명만 남았어요` : '본사 서명만 남았어요',
        sub: [sentText(r), '문서를 확인하고 서명해 주세요'].filter(Boolean).join(' · '),
        act: ['sign', '확인하고 서명'],
        pri: (r.signLeft ?? 99) / 100,
      });
    } else if (r.st === 'wait') {
      out.push({
        ...base,
        tag: ST.wait,
        text: `${names(r.t.left)} 서명을 기다려요${r.t.kind === 'both' ? ' · 본사 서명도 남았어요' : ''}`,
        sub: [sentText(r), r.t.seen.length ? '열어 봤지만 아직 서명 전' : '아직 안 열어 봤어요'].filter(Boolean).join(' · '),
        act: ['send', '다시 보내기'],
        pri: (r.signLeft != null && r.signLeft <= 3 ? 1 : 3) + (r.signLeft ?? 99) / 100,
      });
    } else if (r.st === 'draft') {
      const warn = r.f.warnings?.[0];
      out.push({
        ...base,
        tag: ST.draft,
        text: '아직 서명 요청을 보내지 않았어요',
        sub: warn ?? '요청을 시작하면 본문이 잠기고 서명 링크가 만들어져요',
        subWarn: !!warn,
        act: ['start', '서명 요청하기'],
        pri: warn ? 2 : 4,
      });
    } else if (r.st === 'lapsed') {
      out.push({
        ...base,
        tag: ST.lapsed,
        text: r.t.left.length ? `${names(r.t.left)} 서명을 기한 안에 받지 못했어요` : '서명 기한이 지났어요',
        sub: `보낸 뒤 ${SIGN_DAYS}일이 지나 만료됐어요. 다시 받으려면 새로 써요`,
        act: ['redo', '새로 쓰기'],
        pri: 5,
      });
    } else if (r.st === 'reject') {
      out.push({ ...base, tag: ST.reject, text: '서명을 거절했어요', sub: '상세에서 기록을 확인해 주세요', act: ['open', '열기'], pri: 5 });
    } else if (ends && r.st === 'done' && r.endLeft != null && r.endLeft <= END_SOON) {
      const gone = r.endLeft < 0;
      out.push({
        ...base,
        tag: gone ? ['만료 지남', 'risk'] : ['곧 만료', 'warn'],
        text: gone ? `계약 기간이 ${dot(r.c.endDate)}에 끝났어요` : `계약이 ${dot(r.c.endDate)}에 끝나요`,
        sub: '이어 가려면 새 계약서를 써서 다시 서명을 받아요',
        due: dday(r.endLeft),
        dueTone: gone || r.endLeft <= 30 ? 'risk' : 'warn',
        act: ['redo', '새 계약서'],
        pri: 4.5 + r.endLeft / 1000,
      });
    }
  }
  return out.sort((a, b) => a.pri - b.pri);
}

/* ---------- 가맹계약 만료 ---------- */
export type Win = 'past' | 'w90' | 'w180' | 'y1' | 'later' | 'none';
export const WIN: Record<Win, { name: string; note: string; tone: Tone }> = {
  past: { name: '만료 지남', note: '계약 기간이 끝났어요', tone: 'risk' },
  w90: { name: '90일 안', note: '통지 기한(만료 90일 전)이 지났어요', tone: 'warn' },
  w180: { name: '90~180일', note: '지금이 갱신 · 조건 변경 통지 기간이에요', tone: 'warn' },
  y1: { name: '1년 안', note: '통지 기간 전이에요', tone: '' },
  later: { name: '1년 넘게', note: '여유가 있어요', tone: '' },
  none: { name: '날짜 없음', note: '매장 정보에 계약 만료일이 없어요', tone: '' },
};
export const WIN_KEYS: Win[] = ['past', 'w90', 'w180', 'y1', 'later'];
export const winOf = (d: number | null): Win => (d == null ? 'none' : d < 0 ? 'past' : d <= 90 ? 'w90' : d <= 180 ? 'w180' : d <= 365 ? 'y1' : 'later');
/** 갱신을 챙길 구간 */
export const NEED: Win[] = ['past', 'w90', 'w180'];

export interface ExpRow {
  s: CStore;
  /** 만료까지 남은 날 */
  d: number | null;
  win: Win;
  /** 이 매장의 전자계약 (가맹계약서 · 진행 중인 것 먼저) */
  c?: Contract;
  /** 진행 중인 가맹계약서 (작성 중 · 서명 대기) */
  live?: Contract;
  /** 계약 기간이 시작됐나 (오픈 준비 매장은 아직) */
  started: boolean;
  /** 계약 기간 중 지난 몫 0~1 */
  pct: number | null;
}
export function expiryModel(stores: CStore[], contracts: Contract[], td: string) {
  const fr = stores.filter((s) => s.type === 'FRANCHISE' && s.status !== 'CLOSED');
  const rank = (x: Contract) => (x.tpl === 'franchise' ? 0 : 10) + (x.status === '서명대기' || x.status === '작성중' ? 0 : x.status === '완료' ? 1 : 2);
  const rows: ExpRow[] = fr
    .map((s) => {
      const d = s.contractEnd ? daysBetween(td, s.contractEnd) : null;
      const mine = contracts.filter((x) => x.storeId === s.id && x.kind !== '보관').sort((a, b) => rank(a) - rank(b));
      const live = mine.find((x) => x.tpl === 'franchise' && (x.status === '서명대기' || x.status === '작성중'));
      const total = s.contractStart && s.contractEnd ? daysBetween(s.contractStart, s.contractEnd) : 0;
      const gone = s.contractStart ? daysBetween(s.contractStart, td) : 0;
      return {
        s,
        d,
        win: winOf(d),
        c: mine[0],
        live,
        started: !s.contractStart || s.contractStart <= td,
        pct: total > 0 ? Math.min(1, Math.max(0, gone / total)) : null,
      };
    })
    .sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
  const cnt = Object.fromEntries((['past', 'w90', 'w180', 'y1', 'later', 'none'] as Win[]).map((k) => [k, rows.filter((r) => r.win === k).length])) as Record<Win, number>;
  const need = rows.filter((r) => NEED.includes(r.win));
  const next = rows.find((r) => r.d != null && r.d >= 0);
  return { rows, cnt, need, next, live: rows.filter((r) => r.live).length, prep: rows.filter((r) => !r.started) };
}
export type ExpM = ReturnType<typeof expiryModel>;

/** 갱신 계약서 초안: 계약 형태 '갱신', 제목에 (갱신) */
export const renewTitle = (title: string) => title.replace(TEMPLATES.franchise.title, `${TEMPLATES.franchise.title} (갱신)`);
