import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { CompController } from './comp.controller';
import type { CompService } from './comp.service';

const hq = (access: AuthUser['access']): AuthUser => ({
  id: 'u',
  kind: 'HQ',
  name: 'u',
  hqRole: 'STAFF',
  canApprove: false,
  access,
  storeIds: [],
});

describe('경쟁 · 배달: 배달 현황(매장별 매출 금액)', () => {
  const service = {
    dlv: jest.fn().mockResolvedValue({ rows: [] }),
  } as unknown as CompService;
  const ctrl = new CompController(service);

  beforeEach(() => jest.clearAllMocks());

  it('매출 메뉴 보기 권한이 없으면 막고 서비스도 부르지 않는다', () => {
    expect(() => ctrl.dlv(hq({ comp: 'READ', sales: 'NONE' }))).toThrow(
      ForbiddenException,
    );
    expect(() => ctrl.dlv(hq({ comp: 'READ' }))).toThrow(ForbiddenException);
    expect(service.dlv).not.toHaveBeenCalled();
  });

  it('매출 메뉴 보기 권한이 있으면 연다', async () => {
    await ctrl.dlv(hq({ comp: 'READ', sales: 'READ' }));
    expect(service.dlv).toHaveBeenCalledTimes(1);
  });
});
