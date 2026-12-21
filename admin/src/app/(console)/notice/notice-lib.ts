'use client';

import { toast } from '@the-besir/ui';

/* =====================================================================
 * 점주 소통: 옛 화면(page.tsx)과 2차(v2/)가 같이 쓰는 타입 · 문구 · 인쇄.
 * 옛 page.tsx 에 있던 것을 그대로 옮겼다 (page 파일은 기본 내보내기 말고 내보낼 수 없어서).
 * ===================================================================== */

export type NType = 'GENERAL' | 'NEGOTIATION' | 'CONSENT';
export type CKind = 'ACCOUNT' | 'AD' | 'PROMO' | 'ETC';
export interface PromoMeta {
  event?: string;
  from?: string;
  to?: string;
  rate?: string;
  limit?: string;
  cost?: string;
}
export interface NoticeRow {
  id: string;
  type: NType;
  title: string;
  body: string;
  allStores: boolean;
  startsAt: string | null;
  endsAt: string | null;
  status: 'active' | 'closed' | 'void';
  consentKind: CKind | null;
  meta: PromoMeta | null;
  meeting: string | null;
  result: string | null;
  createdAt: string;
  targetCount: number;
  responded: number;
  opinions: number;
  agreed: number;
  disagreed: number;
  consent: { need: number | null; pct: number; ok: boolean | null; short: number; franchise: number; agreed: number } | null;
}
export interface StoreAck {
  id: string;
  name: string;
  type: string;
  target: boolean;
  readAt: string | null;
  opinion: string | null;
  opinionAt: string | null;
  agreedAt: string | null;
  disagreedAt: string | null;
  disagreeReason: string | null;
  signerName: string | null;
  signerBirth: string | null;
  signerPhone: string | null;
  signature: string | null;
}
export type Detail = Omit<NoticeRow, 'targetCount' | 'responded' | 'opinions' | 'agreed' | 'disagreed'> & {
  resultAt: string | null;
  storeIds: string[];
  stores: StoreAck[];
};
export interface Req {
  id: string;
  storeName: string;
  userName: string;
  kind: string;
  body: string;
  status: 'open' | 'doing' | 'done';
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
}
export interface Store {
  id: string;
  name: string;
  type: string;
  status: string;
}

export const TYPE_TAG: Record<NType, [string, string]> = {
  GENERAL: ['공지', 'blu'],
  NEGOTIATION: ['필수품목 협의', 'yel'],
  CONSENT: ['동의서', 'red'],
};
export const CKIND: Record<CKind, string> = { ACCOUNT: '매장 계정 로그인 동의', AD: '광고 동의', PROMO: '판촉 동의', ETC: '기타 동의' };
export const REQ: Record<Req['status'], [string, string]> = { open: ['접수', 'red'], doing: ['처리중', 'yel'], done: ['완료', 'grn'] };

export const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
export const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');
export const phone = (v: string | null) => (v ? v.replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3') : '');
export const brand = (ss: Store[]) => ss.filter((s) => s.type !== 'PARTNER' && s.status !== 'CLOSED');
export const won = (v?: string) => (v ? `${Number(v.replace(/\D/g, '')).toLocaleString('ko-KR')}원` : '');

export const NEGOTIATION_BODY = (from: string, to: string) =>
  `1. 변경 내용\n- 품목: \n- 현재 공급가: 원 → 변경 공급가: 원 (적용 예정일: )\n\n2. 변경 사유와 근거\n- (원재료 시세 · 매입가 변동 자료 등 구체적으로)\n\n3. 협의 방법과 기간\n- 기간: ${md(from)} ~ ${md(to)}\n- 방법: 점주 앱 공지 탭에 의견 남기기 또는 본사 방문 · 전화 협의\n\n의견을 주시면 본사 입장과 판단 근거를 정리해 결과를 다시 알려 드리겠습니다. 결과 통지 전에는 변경을 적용하지 않습니다.`;

/** 초안: 서버가 계정 정보를 암호화해 두고 정해진 일에만 쓴다는 현재 구조에 맞춘 문구. 보내기 전에 검토 필요 */
export const ACCOUNT_BODY = `안성깍두기 본사는 매장 운영 지원을 위해 아래와 같이 매장 계정 사용에 대한 동의를 요청드립니다.

1. 사용하는 계정
- 매장 POS(키움 · 오케이포스), 배달앱, 네이버 플레이스 등 본사가 안내한 매장 계정

2. 사용 목적
- 매출 · 메뉴 판매 기록 조회와 집계
- 리뷰 확인과 (승인된) 답글 등록
- 위 목적 외에는 사용하지 않습니다. 결제 · 정산 계좌 변경, 메뉴 · 가격 변경은 하지 않습니다.

3. 보관과 보호
- 계정 정보는 본사 서버에 암호화해서 보관하고, 담당자도 원문을 볼 수 없습니다.
- 자동 조회는 본사 서버에서만 실행되고, 접속 기록을 남깁니다.

4. 기간과 철회
- 가맹계약 기간 동안 사용하며, 언제든 점주 앱 요청 탭에서 "동의 철회"로 철회할 수 있습니다.
- 철회하면 보관 중인 계정 정보를 지체 없이 지웁니다.`;

export const promoBody = (kind: 'AD' | 'PROMO', m: PromoMeta) =>
  `${kind === 'AD' ? '광고' : '판촉행사'} 실시에 대한 동의를 요청드립니다.

1. 행사 이름: ${m.event ?? ''}
2. 실시 기간: ${md(m.from ?? null)} ~ ${md(m.to ?? null)}
3. 점주 분담 비율: ${m.rate ? `${m.rate}%` : ''}
4. 점주 분담 한도: 매장당 ${won(m.limit)}${m.cost ? `\n5. 예상 총비용: ${won(m.cost)}` : ''}

행사 내용:
`;

/* ---------- 인쇄 · PDF ---------- */
const esc = (v: string | null | undefined) =>
  String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const ymdDot = (v: string | null) => (v ? v.slice(0, 10).replace(/-/g, '.') : '');
const full = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '';
const HQ_NAME = '주식회사 푸름에프엔비 (안성깍두기 가맹본부)';
const PRINT_CSS =
  'body{font-family:-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;padding:28px;line-height:1.6;color:#111}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin-top:22px;border-bottom:1px solid #ccc}.m{color:#555;font-size:12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;font-size:12px;vertical-align:top;text-align:left}th{background:#f4f4f4}tr{break-inside:avoid}pre{white-space:pre-wrap;font-family:inherit;margin:4px 0}img.sig{max-width:160px;max-height:60px;display:block}.ok{color:#0a7a3b}.no{color:#c0392b}.wait{color:#999}@page{margin:14mm}@media print{body{padding:0}}';

/** 새 창에 그려 인쇄 창을 띄운다 (PDF 로 저장 가능). 서명 이미지가 다 그려진 뒤 인쇄 */
function openPrint(title: string, body: string) {
  const w = window.open('', '_blank');
  if (!w) return toast('팝업이 막혔어요. 이 사이트의 팝업을 허용해 주세요');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`);
  w.document.close();
  const imgs = Array.from(w.document.images);
  void Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => ((i.onload = r), (i.onerror = r)))))).then(() =>
    setTimeout(() => w.print(), 300),
  );
}

/** 기존 ntPrint: 필수품목 협의 기록 (통지 · 점주 확인과 의견 · 회의록 · 결과 통지) */
export function printNegotiation(d: Detail, targets: StoreAck[], meeting: string, result: string) {
  const e = esc;
  const read = targets.filter((s) => s.readAt).length;
  openPrint(
    `협의 기록 · ${d.title}`,
    `<h1>필수품목 거래조건 변경 협의 기록</h1><div class="m">${HQ_NAME} · 출력 ${ymdDot(kstToday())}${d.status === 'void' ? ' · 무효 처리된 공지' : ''}</div>` +
      `<h2>1. 통지 (${e(full(d.createdAt))})</h2><b>${e(d.title)}</b><pre>${e(d.body)}</pre>` +
      `<div>협의 기간: ${e(ymdDot(d.startsAt))} ~ ${e(ymdDot(d.endsAt))}</div><div>대상 ${targets.length}곳: ${targets.map((s) => e(s.name)).join(', ')}</div>` +
      `<h2>2. 점주 확인 · 의견 (확인 ${read}/${targets.length}곳)</h2><table><tr><th style="width:22%">매장</th><th style="width:20%">확인 시각</th><th>의견</th><th style="width:16%">의견 시각</th></tr>${targets
        .map(
          (s) =>
            `<tr><td>${e(s.name)}</td><td>${s.readAt ? e(full(s.readAt)) : '<span class="no">미확인</span>'}</td><td><pre>${e(s.opinion) || '<span class="wait">없음</span>'}</pre></td><td>${e(full(s.opinionAt))}</td></tr>`,
        )
        .join('')}</table>` +
      `<h2>3. 협의 회의록</h2><pre>${e(meeting || '(없음)')}</pre>` +
      `<h2>4. 결과 통지${d.resultAt ? ` (${e(full(d.resultAt))})` : ''}</h2><pre>${e(result || '(아직 없음)')}</pre>`,
  );
}

/** 동의 현황: 동의서 내용 · 행사 조건 · 동의율 · 매장별 서명(서명자 · 생년월일 · 연락처 · 서명 이미지) */
export function printConsent(d: Detail, targets: StoreAck[]) {
  const e = esc;
  const kind = d.consentKind ? CKIND[d.consentKind] : '동의서';
  const m = d.meta ?? {};
  const promo = d.consentKind === 'AD' || d.consentKind === 'PROMO';
  const agreed = targets.filter((s) => s.agreedAt);
  const no = targets.filter((s) => !s.agreedAt && s.disagreedAt);
  const c = d.consent;
  const rate =
    c && c.need != null
      ? `<div><b class="${c.ok ? 'ok' : 'no'}">가맹점 동의 ${c.agreed}/${c.franchise}곳 (${Math.round(c.pct * 100)}%) · 기준 ${Math.round(c.need * 100)}% ${c.ok ? '충족' : `미달 (${c.short}곳 더 필요)`}</b></div><div class="m">가맹사업법 시행령: 비용을 나눠 내는 광고는 전체 가맹점의 50%, 판촉은 70% 이상이 미리 동의해야 해요. 분모는 전체 가맹점 수예요.</div>`
      : '';
  const row = (s: StoreAck) =>
    s.agreedAt
      ? `<tr><td>${e(s.name)}</td><td class="ok">동의</td><td>${e(full(s.agreedAt))}</td><td>${e(s.signerName)}</td><td>${e(s.signerBirth)}</td><td>${e(phone(s.signerPhone))}</td><td>${s.signature?.startsWith('data:image/') ? `<img class="sig" src="${e(s.signature)}" alt="서명">` : ''}</td></tr>`
      : s.disagreedAt
        ? `<tr><td>${e(s.name)}</td><td class="no">동의하지 않음</td><td>${e(full(s.disagreedAt))}</td><td colspan="4">${e(s.disagreeReason) || '<span class="wait">사유 없음</span>'}</td></tr>`
        : `<tr><td>${e(s.name)}</td><td class="wait">응답 없음</td><td></td><td colspan="4"></td></tr>`;
  openPrint(
    `동의 현황 · ${d.title}`,
    `<h1>${e(kind)} 현황</h1><div class="m">${HQ_NAME} · 출력 ${ymdDot(kstToday())}${d.status === 'void' ? ' · 무효 처리된 동의서' : ''}</div>` +
      `<h2>1. 동의서 (${e(full(d.createdAt))} 발송${d.endsAt ? ` · 마감 ${e(ymdDot(d.endsAt))}` : ''})</h2><b>${e(d.title)}</b><pre>${e(d.body)}</pre>` +
      (promo
        ? `<table><tr><th style="width:22%">행사</th><td>${e(m.event)}</td></tr><tr><th>기간</th><td>${e(ymdDot(m.from ?? null))} ~ ${e(ymdDot(m.to ?? null))}</td></tr><tr><th>점주 분담 비율</th><td>${e(m.rate ? `${m.rate}%` : '')}</td></tr><tr><th>매장당 분담 한도</th><td>${e(won(m.limit))}</td></tr><tr><th>예상 총비용</th><td>${e(won(m.cost))}</td></tr></table>`
        : '') +
      `<h2>2. 집계</h2>${rate}<div>대상 ${targets.length}곳 · 동의 ${agreed.length}곳 · 동의하지 않음 ${no.length}곳 · 응답 없음 ${targets.length - agreed.length - no.length}곳</div>` +
      `<h2>3. 매장별 동의 · 서명</h2><table><tr><th>매장</th><th>결과</th><th>시각</th><th>서명자</th><th>생년월일</th><th>연락처</th><th>서명</th></tr>${targets.map(row).join('')}</table>` +
      `<p class="m">이 문서에는 서명자 개인정보(생년월일 · 연락처 · 서명)가 들어 있어요. 보관 · 전달에 주의해 주세요.</p>`,
  );
}
