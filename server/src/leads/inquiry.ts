/**
 * 홈페이지 창업 문의 신청서(homepage/index.html #applyForm) → 가맹 개설 리드.
 * 로그인 없이 받는 곳이라 입력을 좁히고, 같은 곳에서 너무 자주 보내면 막는다.
 */

/** 홈페이지가 보내는 source 중 받는 값. 나머지는 '홈페이지' */
export const INQUIRY_SOURCES = ['홈페이지', '리틀리', '인스타그램'] as const;

export interface InquiryInput {
  name: string;
  phone: string;
  region?: string;
  type?: string;
  store?: string;
  budget?: string;
  email?: string;
  message?: string;
  source?: string;
}

const clean = (v: string | undefined, max: number) =>
  (v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** 휴대폰 · 일반 전화 숫자 9~11자리 */
export function validPhone(raw: string) {
  const d = raw.replace(/[^0-9]/g, '');
  return d.length >= 9 && d.length <= 11 && d.startsWith('0');
}

/** 리드에 넣을 값. 리드에 칸이 없는 창업 형태 · 점포 · 이메일은 메모로 */
export function inquiryToLead(i: InquiryInput) {
  const source = (INQUIRY_SOURCES as readonly string[]).includes(
    clean(i.source, 20),
  )
    ? clean(i.source, 20)
    : '홈페이지';
  const memo = [
    i.type && `창업 형태: ${clean(i.type, 20)}`,
    i.store && `점포: ${clean(i.store, 20)}`,
    i.email && `이메일: ${clean(i.email, 100)}`,
  ]
    .filter(Boolean)
    .join('\n');
  const message = (i.message ?? '').trim().slice(0, 2000);
  return {
    name: clean(i.name, 40),
    phone: i.phone.trim(),
    region: clean(i.region, 60) || null,
    budget: clean(i.budget, 40) || null,
    source,
    memo: memo || null,
    message: message || null,
  };
}

/**
 * 메모리에 두는 간단한 제한. 서버가 한 대라 이걸로 충분하다.
 * - 같은 접속 주소: 10분에 5건
 * - 같은 번호: 10분 안에 다시 보내면 새로 만들지 않는다 (두 번 누름)
 */
export class InquiryLimiter {
  private hits = new Map<string, number[]>();
  private phones = new Map<string, number>();

  constructor(
    private readonly perIp = 5,
    private readonly windowMs = 10 * 60_000,
  ) {}

  /** 받아도 되면 true (기록까지 한다) */
  allowIp(ip: string, now = Date.now()) {
    const list = (this.hits.get(ip) ?? []).filter(
      (t) => now - t < this.windowMs,
    );
    if (list.length >= this.perIp) {
      this.hits.set(ip, list);
      return false;
    }
    list.push(now);
    this.hits.set(ip, list);
    this.sweep(now);
    return true;
  }

  /** 최근에 같은 번호로 받았으면 true. 아니면 기록하고 false */
  seenPhone(key: string, now = Date.now()) {
    const t = this.phones.get(key);
    if (t !== undefined && now - t < this.windowMs) return true;
    this.phones.set(key, now);
    return false;
  }

  private sweep(now: number) {
    if (this.hits.size < 1000 && this.phones.size < 1000) return;
    for (const [k, v] of this.hits)
      if (!v.some((t) => now - t < this.windowMs)) this.hits.delete(k);
    for (const [k, t] of this.phones)
      if (now - t >= this.windowMs) this.phones.delete(k);
  }
}
