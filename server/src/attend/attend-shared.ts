import type { AttendSite, Store } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { DEFAULT_PAY_CONFIG, type PayConfig } from './pay';

/** 매장 출근 위치. 출퇴근 관리에서 따로 정한 좌표가 없으면 매장 좌표를 쓴다 */
export interface Site {
  id: string;
  name: string;
  type: Store['type'];
  address: string | null;
  lat: number | null;
  lng: number | null;
  radiusM: number;
  fivePlus: boolean;
  /** 좌표를 출퇴근 관리에서 따로 정했는지 */
  custom: boolean;
}

export function siteOf(st: Store & { attendSite: AttendSite | null }): Site {
  const a = st.attendSite;
  const custom = a?.lat != null && a?.lng != null;
  return {
    id: st.id,
    name: st.name,
    type: st.type,
    address: (custom ? a?.address : null) ?? st.address,
    lat: custom ? a.lat : st.lat,
    lng: custom ? a.lng : st.lng,
    radiusM: a?.radiusM ?? 100,
    fivePlus: a?.fivePlus ?? false,
    custom,
  };
}

/** 매장 이름 앞 브랜드 이름을 뗀다: "안성깍두기 평택고덕점" → "평택고덕점" */
export const brandShort = (name: string) => name.replace(/^안성깍두기\s+/, '');

export const ATTEND_KEY = 'attend';

export async function payConfig(prisma: PrismaService): Promise<PayConfig> {
  const s = await prisma.setting.findUnique({ where: { key: ATTEND_KEY } });
  const v = (s?.value ?? {}) as Partial<PayConfig>;
  return {
    minWage:
      typeof v.minWage === 'number' ? v.minWage : DEFAULT_PAY_CONFIG.minWage,
    rates: { ...DEFAULT_PAY_CONFIG.rates, ...(v.rates ?? {}) },
  };
}

/** 직원 비밀번호 처음 값 (대표 결정 2026-12-24: 휴대폰 번호 + 고정 비밀번호) */
export const STAFF_DEFAULT_PASSWORD = '123456789a';
