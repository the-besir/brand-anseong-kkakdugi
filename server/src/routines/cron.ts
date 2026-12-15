/**
 * 간단한 cron 식 (분 시 일 월 요일, 한국 시간). * , - / 를 쓴다. 요일 0=일.
 * 예: "0 6,9 * * *" 매일 06:00 · 09:00, "*\/20 8-23 * * *" 08~23시 20분마다
 */
const RANGES: [number, number][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
];

function field(src: string, [lo, hi]: [number, number]): Set<number> {
  const out = new Set<number>();
  for (const part of src.split(',')) {
    const [range, stepS] = part.split('/');
    const step = stepS === undefined ? 1 : Number(stepS);
    if (!Number.isInteger(step) || step < 1)
      throw new Error(`잘못된 간격: ${part}`);
    let a: number, b: number;
    if (range === '*') [a, b] = [lo, hi];
    else if (range.includes('-'))
      [a, b] = range.split('-').map(Number) as [number, number];
    else {
      a = Number(range);
      b = stepS === undefined ? a : hi;
    }
    if (
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      a < lo ||
      b > hi ||
      a > b
    )
      throw new Error(`범위를 벗어난 값: ${part}`);
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}

export interface Cron {
  src: string;
  sets: Set<number>[];
}

export function parseCron(src: string): Cron {
  const parts = src.trim().split(/\s+/);
  if (parts.length !== 5)
    throw new Error('cron 식은 "분 시 일 월 요일" 다섯 칸이에요.');
  return { src, sets: parts.map((p, i) => field(p, RANGES[i])) };
}

export interface KstParts {
  min: number;
  hour: number;
  day: number;
  month: number;
  dow: number;
  /** 'YYYY-MM-DDTHH:mm' */
  slot: string;
}

const KST = 9 * 3600_000;
export function kstParts(d: Date): KstParts {
  const k = new Date(d.getTime() + KST);
  const p = (n: number) => String(n).padStart(2, '0');
  return {
    min: k.getUTCMinutes(),
    hour: k.getUTCHours(),
    day: k.getUTCDate(),
    month: k.getUTCMonth() + 1,
    dow: k.getUTCDay(),
    slot: `${k.getUTCFullYear()}-${p(k.getUTCMonth() + 1)}-${p(k.getUTCDate())}T${p(k.getUTCHours())}:${p(k.getUTCMinutes())}`,
  };
}

export function matches(c: Cron, t: KstParts) {
  const [mi, h, dd, mo, dw] = c.sets;
  return (
    mi.has(t.min) &&
    h.has(t.hour) &&
    dd.has(t.day) &&
    mo.has(t.month) &&
    dw.has(t.dow)
  );
}

/**
 * now 에서 거꾸로 lookbackMin 분 안에 가장 최근 예정 시각. 서버가 잠깐 멈췄다 켜져도 놓친 실행을 한 번 따라잡는다.
 */
export function latestSlot(
  c: Cron,
  now: Date,
  lookbackMin = 30,
): KstParts | null {
  const base = Math.floor(now.getTime() / 60_000) * 60_000;
  for (let i = 0; i <= lookbackMin; i++) {
    const t = kstParts(new Date(base - i * 60_000));
    if (matches(c, t)) return t;
  }
  return null;
}

/** 화면용 설명 (흔한 모양만) */
export function describeCron(src: string): string {
  const [mi, h, dd, mo, dw] = src.trim().split(/\s+/);
  if (dd !== '*' || mo !== '*') return src;
  const days = dw === '*' ? '매일' : `요일 ${dw}`;
  const step = /^\*\/(\d+)$/.exec(mi);
  if (step) return `${days} ${h === '*' ? '' : `${h}시 `}${step[1]}분마다`;
  if (/^\d+$/.test(mi) && /^[\d,]+$/.test(h))
    return `${days} ${h
      .split(',')
      .map((x) => `${x.padStart(2, '0')}:${mi.padStart(2, '0')}`)
      .join(' · ')}`;
  return src;
}
