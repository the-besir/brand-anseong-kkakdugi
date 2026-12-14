/**
 * 제때 고객지원시스템(ebiz.jette.co.kr) 클라이언트. 브라우저 없이 HTTP 로만 읽는다.
 *
 * 흐름 (2026-12-14 본사 계정으로 확인)
 * 1. POST /api/CommonApi/Login  {userId, password, authNum, remember_p_yn} → [{RETURN}] + 세션 쿠키
 *    RETURN: Y · YY 성공, YS 문자 인증 필요, 85 인증되지 않은 기기, 82 비밀번호 틀림 …
 * 2. POST /api/CS06050/CS06050_GetGrid_TAB1 (주문내역 조회(가맹본부) 주문현황) · _TAB2 (품목)
 *    본문은 :이름 형태의 조회 조건 JSON. 응답 {_Datatable: [...]}
 */

export class JetteLoginError extends Error {}

const BASE = 'https://ebiz.jette.co.kr';

const LOGIN_MESSAGE: Record<string, string> = {
  '10': '없는 사용자예요.',
  '15': '거래가 중지된 사용자예요.',
  '20': '아이디가 만료됐어요.',
  '30': '권한이 없어요.',
  '80': '제때에서 비밀번호를 바꿔야 해요.',
  '82': '비밀번호가 틀려요.',
  '85': '제때가 인증되지 않은 기기로 막았어요. 서버에서는 문자 인증을 넘길 수 없어요.',
  '88': '문자 인증이 필요한데 휴대폰 번호가 등록돼 있지 않아요.',
  YS: '제때가 문자 인증을 요구해요. 서버에서는 문자 인증을 넘길 수 없어요.',
};

export interface JetteOrder {
  no: string;
  shopName: string;
  orderDate: string; // YYYY-MM-DD
  shipDate: string;
  state: string; // 확정 · 저장 …
  type: string; // 일반주문 …
  qty: number;
  outQty: number;
  supply: number;
  vat: number;
  total: number;
}

export interface JetteLine {
  no: string;
  name: string;
  category: string | null;
  unit: string | null;
  qty: number;
  supply: number; // 줄 공급가
  total: number; // 줄 합계
}

const num = (v: unknown) => Math.round(Number(v ?? 0) || 0);
const ymd = (v: string | number | null | undefined) => {
  const s = String(v ?? '').replace(/\D/g, '');
  return s.length >= 8
    ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
    : '';
};

export class JetteClient {
  private readonly cookies = new Map<string, string>();

  private async post(path: string, body: unknown) {
    const res = await fetch(BASE + path, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Requested-With': 'XMLHttpRequest',
        Cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1));
    }
    return { status: res.status, text: await res.text() };
  }

  async login(userId: string, password: string) {
    const res = await this.post('/api/CommonApi/Login', {
      userId,
      password,
      authNum: '',
      remember_p_yn: 'N',
    });
    let code = '';
    try {
      code = String(
        (JSON.parse(res.text) as { RETURN?: string }[])[0]?.RETURN ?? '',
      );
    } catch {
      throw new Error(`제때 로그인 응답을 읽지 못했어요 (HTTP ${res.status}).`);
    }
    if (code !== 'Y' && code !== 'YY') {
      throw new JetteLoginError(
        `제때 로그인 실패: ${LOGIN_MESSAGE[code] ?? `코드 ${code}`}`,
      );
    }
  }

  private async grid(tab: 'TAB1' | 'TAB2', from: string, to: string) {
    const res = await this.post(`/api/CS06050/CS06050_GetGrid_${tab}`, {
      ':SHIPDATE_FROM': from.replace(/-/g, ''),
      ':SHIPDATE_TO': to.replace(/-/g, ''),
      ':ORDERDATE_FROM': null,
      ':ORDERDATE_TO': null,
      // 매장 · 센터 · 소유주는 비우면 로그인한 본사 계정의 전체가 나온다
      ':OWNERID': null,
      ':SHOPID': null,
      ':ITEMNAME': null,
      ':ORDER_STATE': null,
      ':ORDER_TYPE': null,
      ':CENTERID': null,
      ':ITEM_USING': null,
      ':CATEGORY1': null,
      ':CATEGORY2': null,
    });
    try {
      const r = JSON.parse(res.text) as { _Datatable?: unknown };
      const dt =
        typeof r._Datatable === 'string'
          ? JSON.parse(r._Datatable)
          : r._Datatable;
      if (!Array.isArray(dt)) throw new Error();
      return dt as Record<string, string | number | null>[];
    } catch {
      throw new Error(
        `제때 주문 조회 응답을 읽지 못했어요 (${tab}, HTTP ${res.status}).`,
      );
    }
  }

  /** 배송일 기준 기간의 주문과 품목. 날짜는 YYYY-MM-DD */
  async orders(from: string, to: string) {
    const [heads, lines] = await Promise.all([
      this.grid('TAB1', from, to),
      this.grid('TAB2', from, to),
    ]);
    const orders: JetteOrder[] = heads
      .filter((r) => r.ORDER_NO)
      .map((r) => {
        const supply = num(r.TAX_SUPPLY_PRICE) + num(r.FREE_SUPPLY_PRICE);
        const vat = num(r.VAT);
        return {
          no: String(r.ORDER_NO),
          shopName: String(r.SHOPNAME ?? ''),
          orderDate: ymd(r.ORDER_DATE),
          shipDate: ymd(r.SHIPPING_DATE),
          state: String(r.ORDER_STATE ?? ''),
          type: String(r.ORDER_TYPE ?? ''),
          qty: num(r.OM_QTY),
          outQty: num(r.OUT_QTY),
          supply,
          vat,
          total: num(r.TOTAL_AMOUNT) || supply + vat,
        };
      });
    const items: JetteLine[] = lines
      .filter((r) => r.ORDER_NO && r.ITEMNAME)
      .map((r) => ({
        no: String(r.ORDER_NO),
        name: String(r.ITEMNAME).trim(),
        category: r.CATEGORY1_NAME ? String(r.CATEGORY1_NAME) : null,
        unit: r.SALE_UNIT ? String(r.SALE_UNIT) : null,
        qty: num(r.OM_QTY),
        supply: num(r.SUPPLY_PRICE),
        total: num(r.TOTAL_AMOUNT),
      }));
    return { orders, items };
  }
}
