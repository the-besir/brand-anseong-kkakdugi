import { ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';
import { StoresController } from './stores.controller';
import type { StoresService } from './stores.service';
import {
  assertCanListStores,
  canSeeOwnerInfo,
  maskOwnerInfo,
  OWNER_INFO_FIELDS,
} from './store-view';

const hq = (access: AuthUser['access']): AuthUser => ({
  id: 'u',
  kind: 'HQ',
  name: 'u',
  hqRole: 'STAFF',
  canApprove: false,
  access,
  storeIds: [],
});

const none = hq({ stores: 'NONE', mkt: 'NONE', sv: 'NONE' });
const reviewer = hq({ stores: 'NONE', mkt: 'READ', sv: 'READ' });
const storeRead = hq({ stores: 'READ' });
const storeWrite = hq({ stores: 'WRITE' });

const store = {
  id: 's1',
  name: '본점',
  address: '경기 안성시',
  phone: '031-000-0000',
  ownerName: '홍길동',
  ownerPhone: '010-1234-5678',
  ownerEmail: 'a@b.c',
  bizNo: '644-86-01384',
  bizName: '푸름',
  bizOwner: '홍길동',
  bizType: '음식점업',
  bizItem: '한식',
  bizAddress: '서울',
  taxEmail: 'tax@b.c',
  royaltyValue: 2.2,
};

describe('매장 목록 권한', () => {
  it('메뉴 권한이 전부 없음이면 목록을 막는다', () => {
    expect(() => assertCanListStores(none)).toThrow(ForbiddenException);
    expect(() => assertCanListStores(hq({}))).toThrow(ForbiddenException);
  });

  it('어느 메뉴든 보기 권한이 있으면 목록은 열린다', () => {
    expect(() => assertCanListStores(reviewer)).not.toThrow();
    expect(() => assertCanListStores(storeRead)).not.toThrow();
    expect(() => assertCanListStores(storeWrite)).not.toThrow();
  });

  it('점주 연락처 · 사업자 정보는 매장 메뉴 수정 권한이 있어야 본다', () => {
    expect(canSeeOwnerInfo(storeWrite)).toBe(true);
    expect(canSeeOwnerInfo(storeRead)).toBe(false);
    expect(canSeeOwnerInfo(reviewer)).toBe(false);
    expect(canSeeOwnerInfo(none)).toBe(false);
  });

  it('가릴 때는 점주 · 사업자 칸만 비우고 나머지는 그대로 둔다', () => {
    const m = maskOwnerInfo(store);
    for (const k of OWNER_INFO_FIELDS) expect(m[k]).toBeNull();
    expect(m.name).toBe('본점');
    expect(m.address).toBe('경기 안성시');
    expect(m.phone).toBe('031-000-0000');
    expect(m.royaltyValue).toBe(2.2);
    // 원본은 바뀌지 않는다
    expect(store.ownerPhone).toBe('010-1234-5678');
  });
});

describe('StoresController 목록 · 상세', () => {
  const service = {
    list: jest.fn().mockResolvedValue([]),
    get: jest.fn().mockResolvedValue({}),
  } as unknown as StoresService;
  const ctrl = new StoresController(service);

  beforeEach(() => jest.clearAllMocks());

  it('권한이 전부 없음인 본사 계정은 목록을 못 받고 서비스도 부르지 않는다', () => {
    expect(() => ctrl.list(none)).toThrow(ForbiddenException);
    expect(service.list).not.toHaveBeenCalled();
  });

  it('보기 권한이 있으면 목록을 부르고, 부른 사람을 같이 넘긴다', async () => {
    await ctrl.list(reviewer);
    expect(service.list).toHaveBeenCalledWith(reviewer, false);
  });

  it('폐업 매장은 매장 메뉴(?closed=1)에서만 같이 부른다', async () => {
    await ctrl.list(reviewer, '1');
    expect(service.list).toHaveBeenLastCalledWith(reviewer, true);
  });

  it('상세도 부른 사람을 같이 넘긴다', async () => {
    await ctrl.get(storeRead, 's1');
    expect(service.get).toHaveBeenCalledWith('s1', storeRead);
  });
});
