import { toast } from '@the-besir/ui';

export interface SlipLine {
  name: string;
  wage: number;
  tax: string;
  minutes: number;
  days: number;
  base: number;
  juhu: number;
  overtime: number;
  night: number;
  gross: number;
  deduct: { income: number; local: number; pension: number; health: number; care: number; employ: number; total: number };
  net: number;
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const w = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const h = (min: number) => `${Math.floor(min / 60)}시간${min % 60 ? ` ${min % 60}분` : ''}`;

/**
 * 임금명세서 인쇄 (근로기준법 48조: 임금 구성항목 · 계산방법 · 공제내역). 새 창에 A4 로 그리고 인쇄 창을 연다.
 * 여러 명이면 한 장씩 이어서 (인쇄 창에서 'PDF로 저장'하면 PDF)
 */
export function printSlips(month: string, storeName: string, company: string, lines: SlipLine[]) {
  const win = window.open('', '_blank');
  if (!win) return toast('새 창이 막혔어요. 팝업을 허용해 주세요');
  const [y, m] = month.split('-');
  const pages = lines
    .map((l) => {
      const ded = [
        ['소득세', l.deduct.income],
        ['지방소득세', l.deduct.local],
        ['국민연금', l.deduct.pension],
        ['건강보험', l.deduct.health],
        ['장기요양보험', l.deduct.care],
        ['고용보험', l.deduct.employ],
      ].filter(([, v]) => Number(v) > 0);
      return `<section class="pg">
<h1>임금명세서</h1>
<p class="sub">${esc(`${y}년 ${Number(m)}월분 · ${company} ${storeName}`)}</p>
<table class="info"><tr><th>성명</th><td>${esc(l.name)}</td><th>시급</th><td>${esc(w(l.wage))}</td></tr>
<tr><th>근무일수</th><td>${l.days}일</td><th>근무시간</th><td>${esc(h(l.minutes))}</td></tr></table>
<h2>지급 내역</h2>
<table><thead><tr><th>항목</th><th>계산 방법</th><th class="n">금액</th></tr></thead><tbody>
<tr><td>기본급</td><td>${esc(h(l.minutes))} × ${esc(w(l.wage))}</td><td class="n">${esc(w(l.base))}</td></tr>
<tr><td>주휴수당</td><td>주 15시간 이상 일한 주: (주 근무시간 ÷ 40) × 8시간 × 시급</td><td class="n">${esc(w(l.juhu))}</td></tr>
${l.overtime ? `<tr><td>연장근로 가산</td><td>하루 8시간 · 주 40시간 넘는 시간 × 시급 × 0.5</td><td class="n">${esc(w(l.overtime))}</td></tr>` : ''}
${l.night ? `<tr><td>야간근로 가산</td><td>22시~06시 근무 시간 × 시급 × 0.5</td><td class="n">${esc(w(l.night))}</td></tr>` : ''}
<tr class="t"><td colspan="2">지급 합계</td><td class="n">${esc(w(l.gross))}</td></tr></tbody></table>
<h2>공제 내역</h2>
<table><tbody>${ded.length ? ded.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="n">${esc(w(Number(v)))}</td></tr>`).join('') : '<tr><td>공제 없음</td><td class="n">0원</td></tr>'}
<tr class="t"><td>공제 합계</td><td class="n">${esc(w(l.deduct.total))}</td></tr></tbody></table>
<p class="net">실지급액 <b>${esc(w(l.net))}</b></p>
</section>`;
    })
    .join('');
  win.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(`임금명세서 ${month} ${storeName}`)}</title>
<style>
@page{size:A4;margin:16mm}
body{font-family:Pretendard,'Apple SD Gothic Neo',sans-serif;color:#111;margin:0}
.pg{page-break-after:always;padding:8px 0}
.pg:last-child{page-break-after:auto}
h1{font-size:24px;margin:0 0 4px}
h2{font-size:15px;margin:24px 0 8px}
.sub{color:#555;margin:0 0 16px;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{border-bottom:1px solid #ddd;padding:8px 6px;text-align:left}
thead th{background:#f5f5f5}
.info th{width:15%;background:#f5f5f5}
.n{text-align:right;white-space:nowrap}
tr.t td{font-weight:700;border-top:2px solid #111}
.net{margin-top:24px;font-size:16px;text-align:right}
.net b{font-size:22px;margin-left:8px}
</style></head><body>${pages}<script>window.onload=()=>window.print()</script></body></html>`);
  win.document.close();
}
