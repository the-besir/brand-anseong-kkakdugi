import type { ChangeEvent } from 'react';

/**
 * 전화번호 자동 하이픈 (2026-12-19 요청: 번호대로 치면 하이픈이 알아서 들어가게)
 *  - 010: 3-4-4 (치는 동안에도 010-1234-5 처럼 같은 자리에 하이픈)
 *  - 02 (서울): 2-3-4 · 2-4-4
 *  - 그 밖 (011 · 031 · 070 …): 3-3-4 · 3-4-4
 * 숫자만 남기고 최대 11자리.
 */
export function fmtPhone(v: string): string {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.startsWith('02')) {
    const s = d.slice(0, 10);
    if (s.length <= 2) return s;
    if (s.length <= 5) return `${s.slice(0, 2)}-${s.slice(2)}`;
    if (s.length <= 9) return `${s.slice(0, 2)}-${s.slice(2, 5)}-${s.slice(5)}`;
    return `${s.slice(0, 2)}-${s.slice(2, 6)}-${s.slice(6)}`;
  }
  if (d.length <= 3) return d;
  if (d.startsWith('010')) {
    if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
    return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
  }
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 10) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

/** 휴대폰 칸 onChange 에서 쓴다: 하이픈을 넣고, 커서는 친 숫자 바로 뒤에 둔다.
 *  하이픈 바로 뒤에서 지우기를 누르면 하이픈 대신 그 앞 숫자를 지운다. */
export function phoneChange(e: ChangeEvent<HTMLInputElement>, prev: string): string {
  const el = e.target;
  let raw = el.value;
  let caret = el.selectionStart ?? raw.length;
  const digits = (s: string) => s.replace(/\D/g, '');
  if (raw.length < prev.length && digits(raw) === digits(prev) && caret > 0) {
    let i = caret - 1;
    while (i >= 0 && !/\d/.test(raw[i])) i--;
    if (i >= 0) {
      raw = raw.slice(0, i) + raw.slice(i + 1);
      caret = i;
    }
  }
  const n = digits(raw.slice(0, caret)).length;
  const out = fmtPhone(raw);
  let pos = 0;
  for (let k = 0; pos < out.length && k < n; pos++) if (/\d/.test(out[pos])) k++;
  requestAnimationFrame(() => {
    if (document.activeElement === el) el.setSelectionRange(pos, pos);
  });
  return out;
}
