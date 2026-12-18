/**
 * 키움포스 모바일 관리자(m.kiwoompaypos.co.kr) 클라이언트. 브라우저 없이 HTTP 로만 읽는다.
 *
 * 흐름 (2026-12-14 회사 계정으로 확인)
 * 1. GET  /login → ASP.NET WebForms 폼. __VIEWSTATE · __EVENTVALIDATION 등 숨은 칸
 * 2. POST /login → __EVENTTARGET=ctl00$MainContent$btnLogin + 회사코드 · 아이디 · 비밀번호 (암호화 없음)
 * 3. GET  /day   → 숨은 칸 __RequestVerificationToken. 로그인 실패면 로그인 화면으로 돌아간다
 * 4. POST /api/sales/* (JSON) + 헤더 __RequestVerificationToken. 응답은 {d: "<JSON 문자열>"}
 *
 * 회사 계정 하나에 매장이 여럿이다. 매장 코드(0002 등)는 Store.posStoreId 에 둔다.
 */

export class KiwoomLoginError extends Error {}

const BASE = 'https://m.kiwoompaypos.co.kr';
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

export interface KiwoomDay {
  date: string; // YYYY-MM-DD
  total: number; // 실매출 amount_amt. 기존 시트 일매출과 같은 값
  gross: number;
  discount: number;
  orders: number; // 영수건수
  guests: number;
  delivery: number; // 배달 주문 채널
}

export interface KiwoomProduct {
  name: string;
  qty: number;
  amount: number; // 실매출
}

const num = (v: unknown) => Math.round(Number(v ?? 0) || 0);
const compact = (ymd: string) => ymd.replace(/-/g, '');

export class KiwoomClient {
  private readonly cookies = new Map<string, string>();
  private token?: string;
  /** 관리자 사이트 주소 (연동 계정의 접속 사이트, 없으면 기본) */
  constructor(private readonly base = BASE) {}

  private async request(path: string, init: RequestInit = {}) {
    const res = await fetch(this.base + path, {
      ...init,
      redirect: 'manual',
      headers: {
        ...(init.headers as Record<string, string>),
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        'User-Agent': UA,
      },
      signal: AbortSignal.timeout(30_000),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
    return {
      status: res.status,
      location: res.headers.get('location'),
      text: await res.text(),
    };
  }

  /** 폼의 숨은 칸 값 */
  private static hidden(html: string, name: string) {
    const re = new RegExp(
      `<input[^>]*name="${name.replace(/\$/g, '\\$')}"[^>]*value="([^"]*)"`,
      'i',
    );
    const v = re.exec(html)?.[1];
    return v
      ?.replace(/&amp;/g, '&')
      .replace(/&#43;/g, '+')
      .replace(/&#x2B;/gi, '+');
  }

  async login(companyCode: string, userId: string, password: string) {
    const form = await this.request('/login');
    const body = new URLSearchParams({
      __EVENTTARGET: 'ctl00$MainContent$btnLogin',
      __EVENTARGUMENT: '',
      ctl00$MainContent$txtCompanyCodeAsp: companyCode,
      ctl00$MainContent$txtUserIdAsp: userId,
      ctl00$MainContent$txtUserPassAsp: password,
    });
    for (const n of [
      '__VIEWSTATE',
      '__VIEWSTATEGENERATOR',
      '__EVENTVALIDATION',
      '__RequestVerificationToken',
    ]) {
      const v = KiwoomClient.hidden(form.text, n);
      if (v !== undefined) body.set(n, v);
    }
    await this.request('/login', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const day = await this.request('/day');
    const token =
      day.status === 200
        ? KiwoomClient.hidden(day.text, '__RequestVerificationToken')
        : undefined;
    if (!token || /txtUserPassAsp/.test(day.text)) {
      throw new KiwoomLoginError(
        '키움포스 로그인에 실패했어요. 회사코드 · 아이디 · 비밀번호를 확인해 주세요.',
      );
    }
    this.token = token;
  }

  private async api<T>(
    path: string,
    body: Record<string, string>,
  ): Promise<T[]> {
    if (!this.token) throw new Error('로그인 전입니다.');
    const res = await this.request(path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        __RequestVerificationToken: this.token,
      },
    });
    try {
      const outer = JSON.parse(res.text) as { d?: string };
      return JSON.parse(outer.d ?? '[]') as T[];
    } catch {
      throw new Error(
        `키움포스 응답을 읽지 못했어요 (${path}, HTTP ${res.status}).`,
      );
    }
  }

  /** 매장 하나의 기간 일매출. 날짜는 YYYY-MM-DD */
  async days(
    storeCode: string,
    from: string,
    to: string,
  ): Promise<KiwoomDay[]> {
    const rows = await this.api<Record<string, string | number>>(
      '/api/sales/day',
      {
        storeCode,
        startDate: compact(from),
        endDate: compact(to),
      },
    );
    return rows
      .filter((r) => r.store_code === storeCode)
      .map((r) => ({
        date: String(r.sale_dt).slice(0, 10),
        total: num(r.amount_amt),
        gross: num(r.tot_amt),
        discount: num(r.dc_amt),
        orders: num(r.count),
        guests: num(r.member_count),
        delivery: num(r.delivery_order_amt),
      }));
  }

  /** 매장 하나의 하루 시간대별 실매출 · 건수 */
  async hours(storeCode: string, date: string) {
    const rows = await this.api<Record<string, string | number>>(
      '/api/sales/time',
      {
        storeCode,
        startDate: compact(date),
        endDate: compact(date),
      },
    );
    const by = new Map<
      number,
      { hour: number; amount: number; orders: number }
    >();
    for (const r of rows) {
      const hour = Number(r.times);
      if (!Number.isInteger(hour)) continue;
      const h = by.get(hour) ?? { hour, amount: 0, orders: 0 };
      h.amount += num(r.amount_amt);
      h.orders += num(r.count_amt);
      by.set(hour, h);
    }
    return [...by.values()]
      .filter((h) => h.amount || h.orders)
      .sort((a, b) => a.hour - b.hour);
  }

  /** 매장 하나의 하루 상품별 판매 */
  async products(storeCode: string, date: string): Promise<KiwoomProduct[]> {
    const rows = await this.api<Record<string, string | number>>(
      '/api/sales/goodslist',
      {
        storeCode,
        startDate: compact(date),
        endDate: compact(date),
        searchName: '',
        goodsSearchType: '4',
      },
    );
    return rows.map((r) => ({
      name: String(r.statistics_d_goods_name ?? '').trim(),
      qty: num(r.sales_qty),
      amount: num(r.amount_amt),
    }));
  }
}
