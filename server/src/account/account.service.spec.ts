import type { Approval } from '@prisma/client';
import type { ApprovalHandler } from '../approvals/approvals.service';
import type { AuthUser } from '../auth/auth.types';
import { AccountService } from './account.service';

const user = (o: Partial<AuthUser> = {}): AuthUser => ({
  id: 'u1',
  kind: 'OWNER',
  name: '홍길동',
  hqRole: null,
  canApprove: false,
  access: {},
  storeIds: ['s1'],
  ...o,
});

function setup(o: { pending?: object | null; admins?: number } = {}) {
  const op = () => jest.fn().mockReturnValue('op');
  const prisma = {
    approval: { findFirst: jest.fn().mockResolvedValue(o.pending ?? null) },
    user: { count: jest.fn().mockResolvedValue(o.admins ?? 2), update: op() },
    refreshToken: { deleteMany: op() },
    menuPermission: { deleteMany: op() },
    storeMember: { deleteMany: op() },
    pushDevice: { deleteMany: op() },
    notification: { deleteMany: op() },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  let handler: ApprovalHandler | undefined;
  const approvals = {
    registerHandler: (_k: string, h: ApprovalHandler) => (handler = h),
    request: jest.fn().mockResolvedValue({ id: 'a1', createdAt: new Date(0) }),
  };
  const audit = { log: jest.fn() };
  const svc = new AccountService(
    prisma as never,
    approvals as never,
    audit as never,
  );
  svc.onModuleInit();
  return {
    svc,
    prisma,
    approvals,
    run: (a: Partial<Approval>) => handler!(a as Approval),
  };
}

describe('계정 삭제 요청', () => {
  it('점주 요청은 승인함에 account.delete 로 올라간다', async () => {
    const { svc, approvals } = setup();
    await svc.request(user(), ' 폐점 ');
    expect(approvals.request).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'account.delete',
        refId: 'u1',
        storeId: 's1',
        payload: expect.objectContaining({ reason: '폐점' }),
      }),
    );
  });

  it('처리 전 요청이 있으면 새로 만들지 않는다', async () => {
    const { svc, approvals } = setup({ pending: { id: 'a0' } });
    await expect(svc.request(user())).resolves.toEqual({ id: 'a0' });
    expect(approvals.request).not.toHaveBeenCalled();
  });

  it('하나뿐인 대표 계정은 삭제 요청을 막는다', async () => {
    const { svc } = setup({ admins: 1 });
    await expect(
      svc.request(user({ kind: 'HQ', hqRole: 'ADMIN' })),
    ).rejects.toThrow('대표 계정이 하나뿐');
  });

  it('승인되면 개인정보를 지우고 로그인을 막는다', async () => {
    const { prisma, run } = setup();
    await run({ refId: 'u1' });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: expect.objectContaining({
        email: null,
        username: null,
        password: null,
        phone: null,
        phoneHash: null,
        active: false,
      }),
    });
    for (const m of [
      prisma.refreshToken,
      prisma.menuPermission,
      prisma.storeMember,
      prisma.pushDevice,
      prisma.notification,
    ]) {
      expect(m.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    }
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});
