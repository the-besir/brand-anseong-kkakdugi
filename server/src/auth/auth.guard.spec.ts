import type { Rule } from './auth.decorators';
import { AuthGuard } from './auth.guard';
import type { AuthUser } from './auth.types';

// allowed() 는 private 이라 규칙 표만 따로 검사한다
const guard = new AuthGuard(null as never, null as never, null as never);
const allowed = (u: AuthUser, r?: Rule) =>
  (guard as unknown as { allowed: (u: AuthUser, r?: Rule) => boolean }).allowed(
    u,
    r,
  );

const base = { id: 'x', name: 'x', storeIds: [] as string[], access: {} };
const admin: AuthUser = {
  ...base,
  kind: 'HQ',
  hqRole: 'ADMIN',
  canApprove: true,
};
const staff: AuthUser = {
  ...base,
  kind: 'HQ',
  hqRole: 'STAFF',
  canApprove: false,
  access: { logi: 'WRITE', sales: 'READ' },
};
const owner: AuthUser = {
  ...base,
  kind: 'OWNER',
  hqRole: null,
  canApprove: false,
  storeIds: ['s2'],
};
const operator: AuthUser = {
  ...base,
  kind: 'OPERATOR',
  hqRole: null,
  canApprove: true,
};

describe('권한 규칙', () => {
  it('기본 규칙: 본사·운영자만, 점주는 막힘', () => {
    expect(allowed(admin)).toBe(true);
    expect(allowed(staff)).toBe(true);
    expect(allowed(operator)).toBe(true);
    expect(allowed(owner)).toBe(false);
  });

  it('메뉴 권한: 직원은 단계까지만', () => {
    expect(allowed(staff, { type: 'menu', menu: 'logi', level: 'WRITE' })).toBe(
      true,
    );
    expect(
      allowed(staff, { type: 'menu', menu: 'sales', level: 'WRITE' }),
    ).toBe(false);
    expect(allowed(staff, { type: 'menu', menu: 'sales', level: 'READ' })).toBe(
      true,
    );
    expect(allowed(staff, { type: 'menu', menu: 'acct', level: 'READ' })).toBe(
      false,
    );
    expect(allowed(owner, { type: 'menu', menu: 'logi', level: 'READ' })).toBe(
      false,
    );
  });

  it('계정 관리는 대표·운영자만', () => {
    expect(allowed(admin, { type: 'admin' })).toBe(true);
    expect(allowed(operator, { type: 'admin' })).toBe(true);
    expect(allowed(staff, { type: 'admin' })).toBe(false);
    expect(allowed(owner, { type: 'admin' })).toBe(false);
  });

  it('승인은 승인 권한이 있어야 하고 점주는 안 된다', () => {
    expect(allowed(admin, { type: 'approver' })).toBe(true);
    expect(allowed(staff, { type: 'approver' })).toBe(false);
    expect(allowed({ ...staff, canApprove: true }, { type: 'approver' })).toBe(
      true,
    );
    expect(allowed({ ...owner, canApprove: true }, { type: 'approver' })).toBe(
      false,
    );
  });

  it('점주 전용·공용 규칙', () => {
    expect(allowed(owner, { type: 'owner' })).toBe(true);
    expect(allowed(admin, { type: 'owner' })).toBe(false);
    expect(allowed(owner, { type: 'any' })).toBe(true);
  });
});
