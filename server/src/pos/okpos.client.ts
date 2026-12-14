/**
 * 오케이포스 영업정보시스템(kis.okpos.co.kr · nice.okpos.co.kr) 클라이언트. 브라우저 없이 HTTP 로만 읽는다.
 *
 * 흐름 (2026-12-14 본점 계정으로 확인)
 * 1. GET  /login/login_form.jsp   → 쿠키 + 로그인 폼의 일회용 숨은 칸(uuid 이름)
 * 2. POST /login/login_check.jsp  → user_id · user_pwd (암호화 없음)
 * 3. GET  /login/top_frame.jsp    → TokenForm 의 TokenKey(칸 이름) · TokenVal. 로그인 실패면 없다
 * 4. POST /<영역>/ddd.htmlSheetAction → IBSheet 조회. 토큰 칸 + S_CONTROLLER · S_METHOD · S_SAVENAME(받을 열) + 화면 조건.
 *    X-Requested-With · IBUserAgent 헤더가 없으면 Code -9 로 거절한다. 응답은 {Data:[…], Result, Etc} JSON
 */

export class OkposLoginError extends Error {}

export type OkposSite = 'kis' | 'nice';

const HEADERS = {
  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
  'X-Requested-With': 'XMLHttpRequest',
  IBUserAgent: 'IBSheet7',
};

/** 일별 종합 (매출관리 > 매출현황 > 일자별 > 일별종합) */
export interface OkposDay {
  date: string; // YYYY-MM-DD
  total: number; // 실매출 DCM_SALE_AMT. 기존 시트 일매출과 같은 값
  gross: number; // 총매출 TOT_SALE_AMT (할인 전)
  discount: number;
  orders: number; // 영수건수
  guests: number;
  hall: number; // 일반(매장) 채널 실매출
  takeout: number; // 포장 채널 실매출
  delivery: number; // 배달 채널 실매출
}

export interface OkposProduct {
  date: string;
  group: string; // 대분류
  name: string;
  qty: number;
  amount: number; // 실매출
}

const num = (v: unknown) => Number(v ?? 0) || 0;
const ymd = (s: string) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
const HOURS = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));

export class OkposClient {
  private readonly base: string;
  private readonly cookies = new Map<string, string>();
  private token?: { key: string; value: string };

  constructor(site: OkposSite) {
    this.base = `https://${site}.okpos.co.kr`;
  }

  private async request(path: string, init: RequestInit = {}) {
    const res = await fetch(this.base + path, {
      ...init,
      redirect: 'manual',
      headers: {
        ...(init.headers as Record<string, string>),
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(30_000),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
    const charset =
      /charset=([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1] ??
      'utf-8';
    const text = new TextDecoder(charset).decode(await res.arrayBuffer());
    return { status: res.status, text };
  }

  /** 아이디 · 비밀번호로 로그인하고 조회 토큰을 받는다 */
  async login(userId: string, password: string) {
    const form = await this.request('/login/login_form.jsp');
    const body = new URLSearchParams();
    // 로그인 폼의 일회용 숨은 칸: 이름이 uuid 다
    const hidden =
      /<input[^>]*name=['"]([0-9a-f]{8}-[0-9a-f-]{27})['"][^>]*value=['"]([^'"]*)['"]/i.exec(
        form.text,
      );
    if (hidden) body.set(hidden[1], hidden[2]);
    const autoFg = /name=['"]AutoFg['"][^>]*value=['"]([^'"]*)['"]/i.exec(
      form.text,
    );
    body.set('AutoFg', autoFg?.[1] ?? '');
    body.set('user_id', userId);
    body.set('user_pwd', password);
    await this.request('/login/login_check.jsp', {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    const top = await this.request('/login/top_frame.jsp');
    const key = /id=['"]TokenKey['"][^>]*value=['"]([^'"]+)['"]/i.exec(
      top.text,
    )?.[1];
    const value = /id=['"]TokenVal['"][^>]*value=['"]([^'"]+)['"]/i.exec(
      top.text,
    )?.[1];
    if (!key || !value) {
      throw new OkposLoginError(
        '오케이포스 로그인에 실패했어요. 아이디 · 비밀번호와 접속 사이트를 확인해 주세요.',
      );
    }
    this.token = { key, value };
  }

  private async sheet(
    area: string,
    params: Record<string, string>,
    cols: string[],
  ) {
    if (!this.token) throw new Error('로그인 전입니다.');
    const body = new URLSearchParams({
      [this.token.key]: this.token.value,
      S_METHOD: 'search',
      SHEETSEQ: '1',
      S_ORDERBY: '',
      S_SAVENAME: cols.join('|'),
      ...params,
    });
    const res = await this.request(`/${area}/ddd.htmlSheetAction`, {
      method: 'POST',
      body,
      headers: HEADERS,
    });
    let json: {
      Data?: Record<string, string>[];
      Result?: { Code?: number; Message?: string };
    };
    try {
      json = JSON.parse(res.text) as typeof json;
    } catch {
      throw new Error(`오케이포스 응답을 읽지 못했어요 (HTTP ${res.status}).`);
    }
    if (!json.Data) {
      throw new Error(
        `오케이포스 조회 실패 (${params.S_CONTROLLER}, 코드 ${json.Result?.Code}).`,
      );
    }
    return json.Data;
  }

  /** 기간 일별 종합. 날짜는 YYYY-MM-DD */
  async days(from: string, to: string): Promise<OkposDay[]> {
    const rows = await this.sheet(
      'sale/day',
      {
        S_CONTROLLER: 'sale.day.day_total010',
        date1_1: from,
        date1_2: to,
        date_period1: '366',
      },
      [
        'SALE_DATE',
        'TOT_SALE_AMT',
        'TOT_DC_AMT',
        'DCM_SALE_AMT',
        'TOT_SALE_CNT',
        'FD_GST_CNT_T',
        'GEN_DCM_SALE_AMT',
        'PKG_DCM_SALE_AMT',
        'DLV_DCM_SALE_AMT',
      ],
    );
    return rows
      .filter((r) => /^\d{8}$/.test(r.SALE_DATE ?? ''))
      .map((r) => ({
        date: ymd(r.SALE_DATE),
        total: num(r.DCM_SALE_AMT),
        gross: num(r.TOT_SALE_AMT),
        discount: num(r.TOT_DC_AMT),
        orders: num(r.TOT_SALE_CNT),
        guests: num(r.FD_GST_CNT_T),
        hall: num(r.GEN_DCM_SALE_AMT),
        takeout: num(r.PKG_DCM_SALE_AMT),
        delivery: num(r.DLV_DCM_SALE_AMT),
      }));
  }

  /** 하루 시간대별 (0~23시) 실매출 · 영수건수 */
  async hours(
    date: string,
  ): Promise<{ hour: number; amount: number; orders: number }[]> {
    const rows = await this.sheet(
      'sale/day',
      {
        S_CONTROLLER: 'sale.day.day_time010',
        // 시간 묶음 구분자는 ¿ (화면 기본값은 심야·아침·점심·저녁 4묶음). 한 시간씩 24묶음으로 나눈다
        group: HOURS.join('¿'),
        subsum: '1',
        search_end: '',
        date1_1: date,
        date1_2: date,
        date_period1: '366',
        ss_TIME_HH: '',
        EXCST: 'on',
      },
      [
        'SALE_DATE',
        'TOT_AMT',
        ...HOURS.flatMap((_, i) => [`AMT${i + 1}`, `SALE_CNT${i + 1}`]),
      ],
    );
    const r = rows.find((x) => /^\d{8}$/.test(x.SALE_DATE ?? ''));
    if (!r) return [];
    return HOURS.map((_, h) => ({
      hour: h,
      amount: num(r[`AMT${h + 1}`]),
      orders: num(r[`SALE_CNT${h + 1}`]),
    })).filter((x) => x.amount || x.orders);
  }

  /** 하루 상품별 판매 */
  async products(date: string): Promise<OkposProduct[]> {
    const rows = await this.sheet(
      'sale/sale',
      {
        S_CONTROLLER: 'sale.sale.prod015',
        ss_PAGE_OPTION: 'DAY',
        date1_1: date,
        date1_2: date,
        date_period1: '366',
        ss_PROD_CD: '',
        ss_PROD_NM: '',
        ss_LCLS_CD: '',
        ss_MCLS_CD: '',
        ss_SCLS_CD: '',
        ss_SIZE_CLS_CD: '',
        ss_CLS_TEXT: '전체',
        ss_PAGE_SIZE: '1000',
        ss_PAGE_NO1: '1',
      },
      ['SALE_DATE', 'LCLS_NM', 'PROD_NM', 'SALE_QTY', 'DCM_SALE_AMT'],
    );
    return rows
      .filter((r) => r.PROD_NM)
      .map((r) => ({
        date: ymd(r.SALE_DATE),
        group: r.LCLS_NM ?? '',
        name: r.PROD_NM.trim(),
        qty: num(r.SALE_QTY),
        amount: num(r.DCM_SALE_AMT),
      }));
  }
}
