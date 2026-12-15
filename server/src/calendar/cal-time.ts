import { BadRequestException } from '@nestjs/common';

/** 화면 · 구글과 주고받는 한국 시간 문자열 ↔ DB 시각 */

const KST = 9 * 3600_000;
const D = /^\d{4}-\d{2}-\d{2}$/;
const DT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const pad = (n: number) => String(n).padStart(2, '0');
/** DB 시각 → 한국 시간 'YYYY-MM-DDTHH:mm' */
export const kstDateTime = (d: Date) => {
  const k = new Date(d.getTime() + KST);
  return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}T${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`;
};
export const addDay = (ymd: string, n: number) =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10);
const at = (s: string) =>
  new Date(`${s.length === 10 ? `${s}T00:00` : s}:00+09:00`);

/**
 * 종일 일정은 'YYYY-MM-DD' (끝은 마지막 날, 포함), 시간 일정은 'YYYY-MM-DDTHH:mm'.
 * DB 에는 구글처럼 끝을 '다음날 0시'(제외)로 둔다.
 */
export function toRange(allDay: boolean, start: string, end?: string | null) {
  const e = end || start;
  if (allDay) {
    if (!D.test(start.slice(0, 10)) || !D.test(e.slice(0, 10)))
      throw new BadRequestException('날짜 형식이 올바르지 않아요.');
    const s0 = start.slice(0, 10),
      e0 = e.slice(0, 10);
    if (e0 < s0) throw new BadRequestException('끝나는 날이 시작보다 빨라요.');
    return { startAt: at(s0), endAt: at(addDay(e0, 1)) };
  }
  if (!DT.test(start) || !DT.test(e))
    throw new BadRequestException('시간 형식이 올바르지 않아요.');
  const s1 = at(start),
    e1 = at(e);
  if (e1 < s1) throw new BadRequestException('끝나는 시간이 시작보다 빨라요.');
  return { startAt: s1, endAt: e1 };
}

/** DB → 화면 (종일 끝은 마지막 날로) */
export function fromRange(allDay: boolean, startAt: Date, endAt: Date) {
  if (allDay) {
    const s = kstDateTime(startAt).slice(0, 10);
    const e = addDay(kstDateTime(endAt).slice(0, 10), -1);
    return { start: s, end: e < s ? s : e };
  }
  return { start: kstDateTime(startAt), end: kstDateTime(endAt) };
}
