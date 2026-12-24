import type { Access, HqRole, UserKind } from '@prisma/client';

/** 요청마다 가드가 붙여 주는 로그인 사용자 */
export interface AuthUser {
  id: string;
  kind: UserKind;
  name: string;
  hqRole: HqRole | null;
  canApprove: boolean;
  /** 메뉴별 권한. 대표·운영자는 전부 WRITE */
  access: Record<string, Access>;
  /** 대표와 같은 전체 권한 (isHqFull). 없으면 hqRole 로 판단 */
  full?: boolean;
  /** 점주가 연결된 매장 id */
  storeIds: string[];
}

export interface JwtPayload {
  sub: string;
  kind: UserKind;
  /** 직원(알바) 토큰에만 있다. 있으면 본사 가드가 막는다 */
  typ?: string;
}
