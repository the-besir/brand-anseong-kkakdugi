import { Injectable, Logger } from '@nestjs/common';
import type { OpenubJobParams } from './openub-rules';

const API = 'https://api.openub.com/v2';
/** 오픈업은 자기 웹에서 온 요청이 아니면 로그인 없는 조회를 401 로 막는다 (2026-12-19 확인) */
const HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json',
  origin: 'https://www.openub.com',
  referer: 'https://www.openub.com/',
};

/** 경쟁점 찾기 작업(openub.comp) params — comp.service 가 넣는 값 */
export interface OpenubCompParams {
  lat: number;
  lng: number;
  radius: number;
  toks: string[];
  cat: string;
  re: string;
  max: number;
}

/**
 * 오픈업 예비 조회: 맥미니가 꺼졌거나 오픈업 로그인이 풀렸을 때 서버가 로그인 없이 직접 묻는다.
 * 돌려주는 모양은 맥미니 수집기(openub.area · openub.comp)와 같아서 결과 정리는 그대로 쓴다.
 * 로그인 없이도 건물 목록 · 건물 추정 월매출 · 가게 이름 · 업종 · 요일별 매출 · 성별이 나온다(2026-12-19 확인).
 * 가게 한 곳 매출(salesValues)만 가려지고(우리는 쓰지 않음), 작은 건물은 요일 · 성별이 없을 수 있다(화면에서 빈칸).
 */
@Injectable()
export class OpenubDirect {
  private readonly logger = new Logger(OpenubDirect.name);

  private async post(path: string, body: unknown): Promise<any> {
    const r = await fetch(API + path, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    }).catch((e: Error) => {
      throw new Error(`오픈업에 연결하지 못했어요 (${e.message})`);
    });
    if (r.status === 401 || r.status === 403) {
      this.logger.warn(`openub direct ${path} ${r.status}`);
      throw new Error(
        '오픈업이 로그인 없는 조회를 막았어요. 오픈업 로그인을 다시 해야 조회할 수 있어요',
      );
    }
    if (!r.ok)
      throw new Error(`오픈업 조회가 실패했어요 (${path} ${r.status})`);
    return r.json();
  }

  /** 상권 매출 조회 (openub.area 와 같은 원본: bd · gp · det) */
  async area(p: OpenubJobParams) {
    const [bdR, gp] = await Promise.all([
      this.post('/bd/hash', {
        cellTokens: p.toks,
        hashKeys: p.toks,
        globalParam: { categories: p.cat },
      }),
      this.post('/gp', {
        hashKeys: p.toks,
        globalParam: { categories: p.cat },
      }),
    ]);
    const bd: Record<string, unknown> = {};
    let near = '';
    let nd = Infinity;
    for (const [k, b] of Object.entries(
      (bdR?.bd ?? {}) as Record<string, any>,
    )) {
      if (!Array.isArray(b?.center)) continue;
      bd[k] = {
        ROAD_ADDR: b.ROAD_ADDR,
        ADDR: b.ADDR,
        bd_nms: b.bd_nms,
        center: b.center,
      };
      const d =
        (b.center[1] - p.lat) ** 2 +
        ((b.center[0] - p.lng) * Math.cos((p.lat * Math.PI) / 180)) ** 2;
      if (d < nd) {
        nd = d;
        near = k;
      }
    }
    const det = near
      ? ((await this.post('/bd/sales', { rdnu: near, category: p.cat }))
          ?.result ?? {})
      : {};
    return { bd, gp, det };
  }

  /** 주변 경쟁점 (openub.comp 와 같은 원본: scanned · buildings) */
  async comp(p: OpenubCompParams) {
    const radius = Number(p.radius) || 800;
    const max = Math.min(Number(p.max) || 270, 400);
    const g = { globalParam: { categories: p.cat } };
    const [bdR, gpR] = await Promise.all([
      this.post('/bd/hash', { cellTokens: p.toks, hashKeys: p.toks, ...g }),
      this.post('/gp', { hashKeys: p.toks, ...g }),
    ]);
    const S: Record<string, { sales?: number; count?: number }> = {};
    Object.values((gpR ?? {}) as Record<string, any>).forEach((c) =>
      Object.entries(c ?? {}).forEach(([k, v]) => (S[k] = v as any)),
    );
    const rad = (v: number) => (v * Math.PI) / 180;
    const dist = (lng: number, lat: number) => {
      const dLa = rad(lat - p.lat);
      const dLo = rad(lng - p.lng);
      const q =
        Math.sin(dLa / 2) ** 2 +
        Math.cos(rad(p.lat)) * Math.cos(rad(lat)) * Math.sin(dLo / 2) ** 2;
      return 2 * 6371000 * Math.asin(Math.sqrt(q));
    };
    const B = Object.entries((bdR?.bd ?? {}) as Record<string, any>)
      .filter(([, b]) => Array.isArray(b?.center))
      .map(([k, b]) => ({
        k,
        nm: ((b.bd_nms ?? []) as string[]).filter(Boolean).join(', '),
        addr: (b.ROAD_ADDR || b.ADDR || '') as string,
        center: b.center as [number, number],
        d: dist(b.center[0], b.center[1]),
        n: S[k]?.count ?? 0,
      }))
      .filter((b) => b.d <= radius && b.n > 0)
      .sort((a, b) => a.d - b.d)
      .slice(0, max);
    const rx = new RegExp(p.re || '쭈꾸미|주꾸미|쭈삼|쭈꾸|낙지|문어|오징어');
    const out: unknown[] = [];
    let i = 0;
    // 맥미니와 같이 4개씩 천천히 (오픈업이 막지 않게)
    const work = async () => {
      while (i < B.length) {
        const b = B[i++];
        const det = ((
          await this.post('/bd/sales', { rdnu: b.k, category: p.cat })
        )?.result ?? {}) as Record<string, any>;
        const st = ((det.stores ?? []) as any[])
          .map(
            (x) =>
              [String(x.storeNm ?? ''), String(x.category?.sl ?? '')] as [
                string,
                string,
              ],
          )
          .filter(([nm]) => rx.test(nm.replace(/\s+/g, '')));
        if (st.length)
          out.push({
            k: b.k,
            nm: b.nm,
            addr: b.addr,
            center: b.center,
            ms: det.monthSales ?? S[b.k]?.sales ?? null,
            n: b.n,
            st,
          });
        await new Promise((res) => setTimeout(res, 150));
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    return { scanned: B.length, buildings: out };
  }
}
