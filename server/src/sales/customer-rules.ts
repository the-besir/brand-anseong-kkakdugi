/**
 * 고객 분석 (기존 salesCust). 네이버 방문자 리뷰의 '몇 번째 방문'과 방문 키워드를 나눈다.
 * 네이버 키워드는 예약(예약 후 이용 · 예약 없이 이용) · 대기(바로 입장 · ○분 대기) · 목적(일상 · 데이트 …) · 동행(연인・배우자 · 친구 …)이
 * 한 줄로 오므로 이름으로 가른다. 동행은 화면의 다섯 묶음(연인 · 친구 · 동료 · 가족 · 혼자)으로 모은다.
 */

/** 화면 동행 묶음 (admin sales/other.tsx CU_W 와 같은 키) */
export const COMPANIONS = ['연인', '친구', '동료', '가족', '혼자'] as const;
export type Companion = (typeof COMPANIONS)[number];

/** 이름이 다른 쪽(・ · ·)이 섞여 와도 같게 본다 */
const norm = (s: string) =>
  s
    .replace(/[・·•]/g, '・')
    .replace(/\s+/g, ' ')
    .trim();

const COMP: [RegExp, Companion][] = [
  [/^연인・?배우자$|^연인$|^배우자$/, '연인'],
  [/^친구$/, '친구'],
  [/지인|동료/, '동료'],
  // 가족모임은 목적 키워드지만 화면은 가족 동행으로도 센다 (기존과 같다)
  [/^아이$|부모님|친척|형제|가족/, '가족'],
  [/^혼자$/, '혼자'],
];

/** 동행이 아니면서 목적에도 넣지 않을 키워드 (반려동물 같은 동행 꼬리표) */
const OTHER_COMPANION = /반려동물/;

export interface VisitTags {
  companions: Companion[];
  purposes: string[];
  /** 예약 후 이용 = 'yes', 예약 없이 이용 = 'no' */
  reserve: 'yes' | 'no' | null;
  /** 바로 입장 = 'now', 10분 넘게 기다림 = 'long', 10분 안쪽 = 'short' */
  wait: 'now' | 'short' | 'long' | null;
}

export function splitTags(tags: readonly string[]): VisitTags {
  const companions = new Set<Companion>();
  const purposes: string[] = [];
  let reserve: VisitTags['reserve'] = null;
  let wait: VisitTags['wait'] = null;
  for (const raw of tags) {
    const t = norm(raw);
    if (!t) continue;
    if (/^예약/.test(t) || /예약 ?없이/.test(t)) {
      reserve = /없이/.test(t) ? 'no' : 'yes';
      continue;
    }
    if (/바로 ?입장/.test(t)) {
      wait = 'now';
      continue;
    }
    if (/대기/.test(t)) {
      // '10분 이내 대기' 만 짧은 대기, 그 밖(10~30분 · 30분~1시간 · 1시간 이상)은 10분 넘게
      wait = /10분 ?이내/.test(t) ? 'short' : 'long';
      continue;
    }
    const c = COMP.find(([re]) => re.test(t))?.[1];
    if (c) companions.add(c);
    if (t === '가족모임') purposes.push(t);
    else if (!c && !OTHER_COMPANION.test(t)) purposes.push(t);
  }
  // 화면 묶음 순서로 (연인 · 친구 · 동료 · 가족 · 혼자)
  return {
    companions: COMPANIONS.filter((c) => companions.has(c)),
    purposes,
    reserve,
    wait,
  };
}

/** 리뷰 한 줄 → 화면이 쓰는 줄 (가게 · 달 · 방문 횟수 · 나눈 키워드) */
export interface CustRow {
  storeId: string;
  /** 방문일(없으면 작성일) 기준 YYYY-MM */
  ym: string;
  /** 몇 번째 방문 (네이버가 없다고 하면 null) */
  vc: number | null;
  comp: Companion[];
  purp: string[];
  res: VisitTags['reserve'];
  wait: VisitTags['wait'];
}

export function custRow(r: {
  storeId: string;
  visitedAt: Date | null;
  writtenAt: Date | null;
  visitCount: number | null;
  visitTags: string[];
}): CustRow | null {
  const d = r.visitedAt ?? r.writtenAt;
  if (!d) return null;
  const t = splitTags(r.visitTags);
  return {
    storeId: r.storeId,
    ym: d.toISOString().slice(0, 7),
    vc: r.visitCount,
    comp: t.companions,
    purp: t.purposes,
    res: t.reserve,
    wait: t.wait,
  };
}
