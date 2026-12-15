/** 파일 내려받기: 엑셀에서 한글이 깨지지 않게 CSV 앞에 BOM 을 붙인다 */
export function downloadText(name: string, text: string, type: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const cell = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** 표를 엑셀(CSV)로 받기 */
export function downloadCsv(name: string, head: string[], rows: unknown[][]) {
  const text = [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  downloadText(name.endsWith('.csv') ? name : `${name}.csv`, `﻿${text}`, 'text/csv;charset=utf-8');
}
