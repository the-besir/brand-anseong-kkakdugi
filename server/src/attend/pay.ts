/**
 * 알바 월급 계산 (AI 없이 정해진 규칙). 금액 기준값(최저임금 · 4대보험 요율)은 설정(Setting 'attend')에서 바꾼다.
 *
 * - 근무시간: 출근 ~ 퇴근에서 휴게를 뺀다. 휴게를 따로 안 넣었으면 근무 길이로 자동
 *   (4시간 30분 이상 30분, 9시간 이상 1시간: 휴게를 빼고 4시간 · 8시간 일했을 때 법정 휴게)
 * - 주휴수당: 한 주(월~일) 15시간 이상 일했으면 (주 근무시간 ÷ 40, 최대 1) × 8시간 × 시급.
 *   원래는 계약상 소정근로 · 개근 기준이지만 근무 일정을 따로 받지 않아 실제 일한 시간으로 대신한다.
 *   주휴는 그 주 일요일이 있는 달에 넣는다 (달을 걸친 주는 앞 달 날짜 근무도 더한다). 아직 안 끝난 주는 넣지 않는다
 * - 가산수당은 상시 5인 이상 매장만: 연장(하루 8시간 · 주 40시간 넘음) 0.5배 더, 야간(22~06시) 0.5배 더.
 *   휴일근로 가산은 휴일 일정이 없어 넣지 않는다
 * - 공제: 3.3%(소득세 3% + 지방소득세 0.3%) · 4대보험(근로자 몫, 소득세 간이세액은 빼지 않음) · 없음
 * 매장 = 사업장마다 따로 계산한다 (여러 매장에서 일하면 매장별로)
 */

export type TaxMode = 'none' | 'biz33' | 'ins4';

export interface PayConfig {
  /** 최저시급(원). 시급이 이보다 낮으면 경고 */
  minWage: number;
  /** 4대보험 근로자 몫 요율(%). care 는 건강보험료에 곱하는 비율(%) */
  rates: { pension: number; health: number; care: number; employ: number };
}

export const DEFAULT_PAY_CONFIG: PayConfig = {
  minWage: 10320,
  rates: { pension: 4.75, health: 3.595, care: 13.14, employ: 0.9 },
};

export interface PayPunch {
  day: string; // 'YYYY-MM-DD' (한국 시간 출근일)
  inAt: Date;
  outAt: Date | null;
  breakMin: number | null;
}

export interface WeekLine {
  /** 그 주 월요일 */
  from: string;
  /** 그 주 일요일 */
  to: string;
  minutes: number;
  /** 아직 안 끝난 주 (주휴 미반영) */
  pending: boolean;
  juhuMin: number;
}

export interface PayLine {
  minutes: number;
  days: number;
  base: number;
  juhu: number;
  overtime: number;
  night: number;
  gross: number;
  deduct: {
    income: number;
    local: number;
    pension: number;
    health: number;
    care: number;
    employ: number;
    total: number;
  };
  net: number;
  weeks: WeekLine[];
  belowMin: boolean;
}

const KST = 9 * 3600_000;
const DAY = 86_400_000;

/** 한 번 근무의 휴게(분) */
export function breakOf(spanMin: number, set: number | null): number {
  if (set != null) return Math.max(0, Math.min(set, spanMin));
  return spanMin >= 540 ? 60 : spanMin >= 270 ? 30 : 0;
}

/** 한 번 근무의 실제 근무(분). 퇴근 전이면 0 */
export function workMin(p: PayPunch): number {
  if (!p.outAt) return 0;
  const span = Math.max(
    0,
    Math.floor((p.outAt.getTime() - p.inAt.getTime()) / 60_000),
  );
  return span - breakOf(span, p.breakMin);
}

/** 22:00~06:00(한국 시간)에 걸친 분. 휴게는 밤 시간 밖에서 쉰 것으로 본다 */
export function nightMin(p: PayPunch): number {
  if (!p.outAt) return 0;
  const a = p.inAt.getTime() + KST;
  const b = p.outAt.getTime() + KST;
  let total = 0;
  // 출근 전날 22시부터 하루씩 밤 구간을 훑는다
  for (let d = Math.floor(a / DAY) * DAY - DAY; d < b; d += DAY) {
    const s = d + 22 * 3600_000;
    const e = d + 30 * 3600_000;
    total += Math.max(0, Math.min(b, e) - Math.max(a, s));
  }
  return Math.floor(total / 60_000);
}

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10);
const dayT = (s: string) => Date.parse(`${s}T00:00:00Z`);
/** 그 날이 든 주의 월요일 */
export function mondayOf(day: string): string {
  const t = dayT(day);
  const w = new Date(t).getUTCDay(); // 0=일
  return ymd(t - ((w + 6) % 7) * DAY);
}

/** 계산에 필요한 기간: 그 달 1일이 든 주의 월요일 ~ 그 달 말일 */
export function payRange(month: string): { from: string; to: string } {
  const first = `${month}-01`;
  const [y, m] = month.split('-').map(Number);
  const last = ymd(Date.UTC(y, m, 0));
  return { from: mondayOf(first), to: last };
}

const won = (v: number) => Math.round(v);
const floor10 = (v: number) => Math.floor(v / 10) * 10;

/**
 * 한 직원 · 한 매장 · 한 달.
 * punches 는 payRange(month) 기간의 기록 (앞 달 끝 주 포함). today 는 한국 날짜 'YYYY-MM-DD'
 */
export function computePay(input: {
  month: string;
  punches: PayPunch[];
  wage: number;
  tax: TaxMode;
  fivePlus: boolean;
  today: string;
  config: PayConfig;
}): PayLine {
  const { month, wage, fivePlus, today, config } = input;
  const done = input.punches.filter((p) => p.outAt);
  const inMonth = done.filter((p) => p.day.startsWith(month));

  const minutes = inMonth.reduce((s, p) => s + workMin(p), 0);
  const days = new Set(inMonth.map((p) => p.day)).size;
  const base = won((minutes * wage) / 60);
  const night = fivePlus
    ? won((inMonth.reduce((s, p) => s + nightMin(p), 0) * wage * 0.5) / 60)
    : 0;

  // 주 단위: 일요일이 이 달에 있는 주
  const byWeek = new Map<string, PayPunch[]>();
  for (const p of done) {
    const k = mondayOf(p.day);
    byWeek.set(k, [...(byWeek.get(k) ?? []), p]);
  }
  const weeks: WeekLine[] = [];
  let juhuMinTotal = 0;
  let otMin = 0;
  const { from } = payRange(month);
  for (let t = dayT(from); ; t += 7 * DAY) {
    const sun = ymd(t + 6 * DAY);
    if (!sun.startsWith(month)) {
      if (sun > `${month}-31`) break;
      continue;
    }
    const mon = ymd(t);
    const ps = byWeek.get(mon) ?? [];
    const wMin = ps.reduce((s, p) => s + workMin(p), 0);
    const pending = sun >= today;
    // 연장: 하루 8시간 넘는 몫 + (그 나머지가) 주 40시간 넘는 몫
    let dailyOt = 0;
    const perDay = new Map<string, number>();
    for (const p of ps)
      perDay.set(p.day, (perDay.get(p.day) ?? 0) + workMin(p));
    for (const v of perDay.values()) dailyOt += Math.max(0, v - 480);
    const weekOt = Math.max(0, wMin - dailyOt - 2400);
    const regular = wMin - dailyOt - weekOt;
    if (fivePlus && !pending) otMin += dailyOt + weekOt;
    const juhuMin =
      !pending && regular >= 900
        ? Math.round((Math.min(regular, 2400) / 2400) * 480)
        : 0;
    juhuMinTotal += juhuMin;
    if (wMin || pending)
      weeks.push({ from: mon, to: sun, minutes: wMin, pending, juhuMin });
  }
  const juhu = won((juhuMinTotal * wage) / 60);
  const overtime = fivePlus ? won((otMin * wage * 0.5) / 60) : 0;
  const gross = base + juhu + overtime + night;

  const d = {
    income: 0,
    local: 0,
    pension: 0,
    health: 0,
    care: 0,
    employ: 0,
    total: 0,
  };
  if (input.tax === 'biz33') {
    d.income = floor10(gross * 0.03);
    d.local = floor10(d.income * 0.1);
  } else if (input.tax === 'ins4') {
    const r = config.rates;
    d.pension = floor10((gross * r.pension) / 100);
    d.health = floor10((gross * r.health) / 100);
    d.care = floor10((d.health * r.care) / 100);
    d.employ = floor10((gross * r.employ) / 100);
  }
  d.total = d.income + d.local + d.pension + d.health + d.care + d.employ;

  return {
    minutes,
    days,
    base,
    juhu,
    overtime,
    night,
    gross,
    deduct: d,
    net: gross - d.total,
    weeks,
    belowMin: wage < config.minWage,
  };
}

/** 두 좌표 사이 거리(m) */
export function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const R = 6_371_000;
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)));
}

/** 한국 시간 날짜 'YYYY-MM-DD' */
export const kstDay = (d: Date) => ymd(d.getTime() + KST);
