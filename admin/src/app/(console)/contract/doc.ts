/* 계약서 양식 · 본문 렌더러 — 기존 본사앱 TEMPLATES · fieldsIn · roleFields · fillBody · renderDocHtml · docHtml
 * {{필드}}       본사가 채우는 값
 * {{역할:필드}}  해당 서명자가 서명할 때 입력하는 칸
 * [[서명:역할]]  해당 서명자의 서명란
 * 【제목】 / 제N조  제목 · 조항 강조 */
import { DOC_CSS, TPL_DISCLOSURE, TPL_FRANCHISE } from './templates';

export type CKind = '가맹' | '본사' | '기타';
export type TplKey = 'franchise' | 'disclosure' | 'nda' | 'blank';
export interface Signer {
  role: string;
  name: string;
  phone?: string;
  email?: string;
  status?: '대기' | '열람' | '서명' | '거절';
  signedAt?: string;
  /** 서명대기 중인 미서명자의 전용 서명 링크 (서버가 줄 때만) */
  link?: string;
  inputs?: Record<string, string> | null;
  signature?: string | null;
}
export type CStatus = '작성중' | '서명대기' | '완료' | '거절' | '폐기' | '만료';
export interface Contract {
  id?: string;
  title: string;
  kind: CKind | '보관';
  category?: CKind;
  status?: CStatus;
  body: string;
  storeId: string;
  fields: Record<string, string>;
  tpl?: TplKey;
  signers: Signer[];
  startDate?: string;
  endDate?: string;
  memo?: string;
  amount?: string;
  fileUrl?: string;
  /** 보관: 올린 PDF · 사진이 있는지 */
  hasFile?: boolean;
  docHash?: string;
  updatedAt?: string;
  audit?: { at: string; ev: string }[];
  msgs?: { at: string; via: string; to: string }[];
  storeName?: string | null;
  /** 창업 문의에서 만든 계약서 */
  leadId?: string;
  /** 서명자별로 서명 때 채우는 칸 (상세에서만) */
  roles?: { role: string; fields: string[]; spots: number }[];
  warnings?: string[];
  voidReason?: string | null;
  /** 완료본 지문 */
  hash?: string | null;
  /** 상세를 불러왔는지 (목록에는 본문이 없다) */
  full?: boolean;
}

/** 서버(api/v1/contracts) 응답 */
interface SrvSigner {
  id: string;
  role: string;
  name: string;
  status: '서명' | '열람' | '대기' | '작성중';
  signedAt: string | null;
  phone?: string | null;
  email?: string | null;
  link?: string | null;
  inputs?: Record<string, string> | null;
  signature?: string | null;
}
export interface SrvContract {
  id: string;
  tpl: string;
  kind: string;
  title: string;
  status: 'DRAFT' | 'SENT' | 'SIGNED' | 'EXPIRED' | 'CANCELED';
  storeId: string | null;
  storeName: string | null;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
  signerStatus: SrvSigner[];
  body?: string;
  fields?: Record<string, string>;
  roles?: { role: string; fields: string[]; spots: number }[];
  docHash?: string | null;
  hash?: string | null;
  voidReason?: string | null;
  events?: { at: string; ev: string }[];
  warnings?: string[];
  signers?: SrvSigner[];
  /** 종이 · PDF 보관 계약서 (tpl archive) */
  archive?: { memo?: string; amount?: string; fileUrl?: string; hasFile: boolean };
}
const ST_KO: Record<SrvContract['status'], CStatus> = { DRAFT: '작성중', SENT: '서명대기', SIGNED: '완료', EXPIRED: '만료', CANCELED: '폐기' };

/** 서버 응답 → 화면용 계약서 */
export function fromServer(s: SrvContract): Contract {
  const tpl = (['franchise', 'disclosure', 'nda', 'blank'] as TplKey[]).find((k) => k === s.tpl);
  const cat = (['가맹', '본사', '기타'] as CKind[]).find((k) => k === s.kind) ?? '기타';
  if (s.tpl === 'archive')
    return {
      id: s.id,
      title: s.title,
      kind: '보관',
      category: cat,
      status: ST_KO[s.status],
      body: '',
      storeId: s.storeId ?? '',
      storeName: s.storeName,
      fields: {},
      signers: [],
      startDate: s.startsAt ?? undefined,
      endDate: s.endsAt ?? undefined,
      memo: s.archive?.memo || undefined,
      amount: s.archive?.amount || undefined,
      fileUrl: s.archive?.fileUrl || undefined,
      hasFile: !!s.archive?.hasFile,
      updatedAt: s.updatedAt,
      full: true,
    };
  return {
    id: s.id,
    title: s.title,
    kind: cat,
    status: ST_KO[s.status],
    body: s.body ?? '',
    storeId: s.storeId ?? '',
    storeName: s.storeName,
    fields: s.fields ?? {},
    tpl,
    signers: (s.signers ?? s.signerStatus).map((x) => ({
      role: x.role,
      name: x.name,
      phone: x.phone ?? undefined,
      email: x.email ?? undefined,
      status: x.status === '작성중' ? '대기' : x.status,
      signedAt: x.signedAt ?? undefined,
      link: x.link ?? undefined,
      inputs: x.inputs,
      signature: x.signature,
    })),
    startDate: s.startsAt ?? undefined,
    endDate: s.endsAt ?? undefined,
    docHash: s.docHash ?? undefined,
    hash: s.hash,
    updatedAt: s.updatedAt,
    audit: s.events,
    roles: s.roles,
    warnings: s.warnings,
    voidReason: s.voidReason,
    full: s.body !== undefined,
  };
}

/** 화면용 계약서 → 저장 요청 (본문은 서버가 회사 원본 양식으로 고정한다) */
export function toDto(c: Contract) {
  return {
    ...(c.id ? {} : { tpl: c.tpl ?? 'blank' }),
    title: c.title.trim(),
    storeId: c.storeId || null,
    ...(c.id || !c.leadId ? {} : { leadId: c.leadId }),
    fields: c.fields,
    signers: c.signers.map((s) => ({ role: s.role.trim(), name: s.name.trim(), phone: s.phone?.trim() || undefined, email: s.email?.trim() || undefined })),
    startsAt: c.startDate || undefined,
    endsAt: c.endDate || undefined,
  };
}

export const TEMPLATES: Record<TplKey, { title: string; kind: CKind; body: string; defaults?: Record<string, string>; solo?: boolean }> = {
  franchise: {
    title: '안성깍뚜기 가맹계약서',
    kind: '가맹',
    body: TPL_FRANCHISE,
    defaults: {
      '계약 형태': '신규',
      가입비: '22,000,000원',
      교육비: '3,300,000원',
      계약이행보증금: '2,000,000원',
      로열티: '월 매출액의 2.2% (부가세 포함, 매월 5일까지 납부)',
      영업지역: '가맹점 중앙 기준 반경 500m (특수상권 제외)',
      '가맹비 비고': '정보공개서 기준',
      특약사항: '없음',
    },
  },
  disclosure: {
    title: '가맹계약서·정보공개서 사전 제공 확인서',
    kind: '가맹',
    body: TPL_DISCLOSURE,
    defaults: { '제공 방법': '전자문서(카카오톡 링크) 및 출력물' },
    solo: true,
  },
  nda: {
    title: '비밀유지 서약서',
    kind: '본사',
    body: `비 밀 유 지 서 약 서

본인 {{성명}}은(는) 주식회사 푸름에프엔비(안성깍뚜기)와의 {{관계(직원/협력업체)}} 관계에서 알게 된 레시피, 양념 배합, 원가, 가맹점 정보 등 일체의 영업비밀을 재직(계약) 중은 물론 종료 후에도 제3자에게 누설하거나 부정하게 사용하지 않을 것을 서약합니다.
위반 시 관계 법령에 따른 민·형사상 책임을 집니다.

서약일 : {{계약일}}
서약자 : {{성명}}  [[서명:을]]
연락처 : {{을:연락처}}`,
    solo: true,
  },
  blank: {
    title: '일반 계약서',
    kind: '기타',
    body: `계 약 서

{{갑}}(이하 "갑")과 {{을}}(이하 "을")은 다음과 같이 계약한다.

제1조 (목적) {{목적}}
제2조 (기간) {{계약 시작일}} ~ {{계약 종료일}}
제3조 (금액) {{금액}}

계약일 : {{계약일}}

갑 : {{갑}}  [[서명:갑]]
을 : {{을}}  [[서명:을]]`,
  },
};

export const CST: Record<CStatus, string> = { 작성중: '', 서명대기: 'blu', 완료: 'grn', 거절: 'red', 폐기: '', 만료: 'yel' };
export const fieldsIn = (body: string) => [...new Set([...String(body).matchAll(/\{\{\s*([^}:]+?)\s*\}\}/g)].map((m) => m[1]))];
export const roleFields = (body: string) =>
  [...new Set([...String(body).matchAll(/\{\{\s*([^}:]+?)\s*:\s*([^}]+?)\s*\}\}/g)].map((m) => `${m[1]} · ${m[2]}`))];
export const fillBody = (b: string, f: Record<string, string>) => String(b || '').replace(/\{\{\s*([^}:]+?)\s*\}\}/g, (m, k: string) => (f[k] ? f[k] : '＿＿＿＿'));
export const phoneOk = (p?: string) => String(p || '').replace(/\D/g, '').length >= 10;
export const fmtPhone = (p?: string) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.length === 11 ? d.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3') : d.length === 10 ? d.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3') : p || '';
};

const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

/** 본문 → HTML (미리보기 · 인쇄용, 서명 칸은 빈칸으로) */
export function renderDocHtml(body: string) {
  return String(body || '')
    .split('\n')
    .map((raw) => {
      let line = esc(raw);
      line = line.replace(/\{\{\s*([^}:]+?)\s*:\s*([^}]+?)\s*\}\}/g, (m, role: string, key: string) => `<span class="dblank">${esc(key)}</span>`);
      line = line.replace(/\[\[\s*서명\s*:\s*([^\]]+?)\s*\]\]/g, (m, role: string) => `<span class="dblank">${esc(role)} 서명</span>`);
      if (/^【.*】/.test(raw)) return `<h3 class="dh">${line}</h3>`;
      if (/^제\s?\d+조/.test(raw)) {
        const m = line.match(/^(제\s?\d+조\s?(\([^)]*\))?)([\s\S]*)$/);
        return m ? `<p class="dp"><b>${m[1]}</b>${m[3]}</p>` : `<p class="dp">${line}</p>`;
      }
      if (!raw.trim()) return '<div class="dgap"></div>';
      return `<p class="dp">${line}</p>`;
    })
    .join('');
}

/** 새 창에 문서 열기 (기존 previewDoc · docHtml) */
export function previewDoc(c: Pick<Contract, 'title' | 'body' | 'fields'>) {
  const w = window.open('', '_blank');
  if (!w) return;
  w.document.write(
    `<!doctype html><meta charset="utf-8"><title>${esc(c.title)}</title><style>body{font-family:Pretendard,-apple-system,sans-serif;max-width:780px;margin:30px auto;padding:0 24px;color:#111;line-height:1.75;font-size:13.5px}.doc{white-space:normal}${DOC_CSS}.a{font-size:11px;color:#666;border-top:1px solid #ddd;margin-top:30px;padding-top:10px}@media print{button{display:none}}</style>
  <button onclick="print()" style="float:right;padding:8px 14px">PDF로 저장 / 인쇄</button><div class="doc">${renderDocHtml(fillBody(c.body, c.fields))}</div>`,
  );
  w.document.close();
}

/* 날짜 도우미 (KST, YYYY-MM-DD) */
export const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00+09:00`) - Date.parse(`${a}T12:00:00+09:00`)) / 86400000);
export const addDays = (ds: string, n: number) => {
  const d = new Date(`${ds}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dtLabel = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }).format(d);
  return `${ymd.slice(5).replace('-', '/')} ${hm}`;
};
