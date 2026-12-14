/** 한국 시간 기준 날짜 'YYYY-MM-DD' */
export function kstDate(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
}

/** 'YYYY-MM-DD' → DB @db.Date 비교용 Date */
export const dbDate = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);

export const ymdOf = (d: Date) => d.toISOString().slice(0, 10);
