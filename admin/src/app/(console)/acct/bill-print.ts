import { toast } from '@the-besir/ui';
import { won } from '@/lib/format';

/** 인쇄에 쓰는 청구서 값 (api/v1/billing/bills/:id) */
export interface PrintBill {
  no: string;
  kindName: string;
  period: string;
  storeName: string;
  ownerName: string | null;
  amount: number;
  left: number;
  issuedAt: string | null;
  dueAt: string | null;
  memo: string | null;
  items: { name: string; amount: number; taxable: boolean }[];
  payments: { amount: number }[];
  doc?: {
    bizName: string | null;
    bizNo: string | null;
    bizOwner: string | null;
    bizAddress: string | null;
    hqBizNo: string | null;
    bank: string | null;
  };
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** 청구서 인쇄: 새 창에 A4 청구서를 그리고 인쇄 창을 연다 (인쇄 창에서 'PDF로 저장'하면 PDF) */
export function printBill(b: PrintBill, bank: string | null) {
  const w = window.open('', '_blank');
  if (!w) return toast('새 창이 막혔어요. 팝업을 허용하거나 PC 에서 해 주세요');
  const d = b.doc;
  const rows = b.items
    .map((i) => `<tr><td>${esc(i.name)}${i.taxable ? '' : ' <small>(세금계산서 제외)</small>'}</td><td class="n">${esc(won(i.amount))}</td></tr>`)
    .join('');
  const paid = b.payments.reduce((a, p) => a + p.amount, 0);
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(`${b.kindName} 청구서 ${b.no}`)}</title>
<style>
@page{size:A4;margin:18mm}
body{font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#111;font-size:13px;margin:0}
h1{font-size:26px;letter-spacing:8px;text-align:center;margin:0 0 6px}
.no{text-align:center;color:#666;margin-bottom:22px}
.two{display:flex;gap:16px;margin-bottom:18px}
.two>div{flex:1;border:1px solid #bbb;padding:10px 12px}
.two b{display:block;margin-bottom:6px;font-size:12px;color:#666}
table{width:100%;border-collapse:collapse}
td,th{border-bottom:1px solid #ddd;padding:8px 6px;text-align:left}
th{background:#f4f4f4;font-size:12px}
.n{text-align:right;white-space:nowrap}
.tot td{font-weight:700;border-top:2px solid #111;font-size:15px}
.meta{margin:16px 0;line-height:1.9}
.foot{margin-top:40px;text-align:right;font-size:15px}
@media print{.bar{display:none}}
.bar{padding:10px;text-align:right;background:#f4f4f4;margin-bottom:16px}
</style></head><body>
<div class="bar"><button onclick="print()">인쇄 · PDF 저장</button></div>
<h1>청 구 서</h1>
<div class="no">${esc(b.kindName)} · 청구번호 ${esc(b.no)} · ${esc(b.period)}</div>
<div class="two">
<div><b>받는 곳</b>${esc(d?.bizName || b.storeName)} 귀하<br>${d?.bizNo ? `사업자등록번호 ${esc(d.bizNo)}<br>` : ''}${d?.bizOwner || b.ownerName ? `대표 ${esc(d?.bizOwner || b.ownerName)}<br>` : ''}${d?.bizAddress ? esc(d.bizAddress) : ''}</div>
<div><b>보내는 곳</b>안성깍두기 본사<br>${d?.hqBizNo ? `사업자등록번호 ${esc(d.hqBizNo)}<br>` : ''}발행일 ${esc(b.issuedAt ?? '')}</div>
</div>
<table><thead><tr><th>항목</th><th class="n">금액</th></tr></thead><tbody>${rows}
<tr class="tot"><td>합계 (부가세 포함)</td><td class="n">${esc(won(b.amount))}</td></tr>
${paid ? `<tr><td>입금</td><td class="n">−${esc(won(paid))}</td></tr><tr class="tot"><td>남은 금액</td><td class="n">${esc(won(b.left))}</td></tr>` : ''}
</tbody></table>
<div class="meta">납부 기한: <b>${esc(b.dueAt ?? '')}</b><br>입금 계좌: <b>${esc(d?.bank || bank || '본사에 문의')}</b>${b.memo ? `<br>메모: ${esc(b.memo)}` : ''}</div>
<div class="foot">위 금액을 청구합니다.<br><br><b>안성깍두기 본사</b></div>
<script>setTimeout(function(){print()},300)</script>
</body></html>`);
  w.document.close();
}
