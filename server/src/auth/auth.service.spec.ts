import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

const DAY = 86_400_000;

function setup(row: object | null, childWon = 0, reread: object | null = row) {
  const prisma = {
    refreshToken: {
      findUnique: jest
        .fn()
        .mockResolvedValueOnce(row)
        .mockResolvedValue(reread),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: childWon }),
      create: jest.fn().mockResolvedValue({ id: 'new' }),
    },
  };
  const jwt = { signAsync: jest.fn().mockResolvedValue('access') };
  const audit = { log: jest.fn() };
  const svc = new AuthService(
    prisma as never,
    jwt as never,
    {} as never,
    audit as never,
    {} as never,
  );
  return { svc, prisma, audit };
}

const token = (o: object = {}) => ({
  id: 'r1',
  userId: 'u1',
  device: null,
  familyId: 'f1',
  replacedById: null,
  expiresAt: new Date(Date.now() + 10 * DAY),
  revokedAt: null,
  user: { id: 'u1', kind: 'OWNER', active: true },
  ...o,
});

describe('AuthService.refresh', () => {
  it('쓰지 않은 갱신 토큰은 바꾸고 새 토큰을 준다', async () => {
    const { svc, prisma } = setup(token());
    const t = await svc.refresh('rt');
    expect(t.accessToken).toBe('access');
    expect(prisma.refreshToken.update).toHaveBeenCalled();
    expect(prisma.refreshToken.create).toHaveBeenCalled();
  });

  it('막 바뀐 토큰이 동시 요청으로 다시 오면 로그인을 끊지 않고 새 토큰을 준다', async () => {
    const { svc, prisma, audit } = setup(
      token({ revokedAt: new Date(Date.now() - 5_000) }),
    );
    const t = await svc.refresh('rt');
    expect(t.accessToken).toBe('access');
    expect(prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('바꿀 때 같은 묶음으로 새 토큰을 만들고 다음 토큰을 적어 둔다', async () => {
    const { svc, prisma } = setup(token());
    const t = await svc.refresh('rt');
    expect(t).toEqual({
      accessToken: 'access',
      refreshToken: expect.any(String),
    });
    expect(prisma.refreshToken.create.mock.calls[0][0].data.familyId).toBe(
      'f1',
    );
    expect(prisma.refreshToken.update.mock.calls[0][0].data.replacedById).toBe(
      'new',
    );
  });

  it('예전 토큰(묶음 없음)은 자기 id 를 묶음으로 이어 간다', async () => {
    const { svc, prisma } = setup(token({ familyId: null }));
    await svc.refresh('rt');
    expect(prisma.refreshToken.create.mock.calls[0][0].data.familyId).toBe(
      'r1',
    );
  });

  it('응답을 못 받아 헌 토큰이 늦게 와도, 다음 토큰이 안 쓰였으면 끊지 않고 새로 준다', async () => {
    const { svc, prisma, audit } = setup(
      token({
        revokedAt: new Date(Date.now() - 3 * 60 * 60_000),
        replacedById: 'c1',
      }),
      1,
    );
    const t = await svc.refresh('rt');
    expect(t.accessToken).toBe('access');
    // 안 쓰인 다음 토큰만 버린다
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.refreshToken.updateMany.mock.calls[0][0].where.id).toBe('c1');
    expect(audit.log.mock.calls[0][0].action).toBe('auth.refresh-recover');
  });

  it('다음 토큰이 이미 쓰였으면 도난으로 보고 그 묶음(기기)만 끊는다', async () => {
    const { svc, prisma, audit } = setup(
      token({
        revokedAt: new Date(Date.now() - 10 * 60_000),
        replacedById: 'c1',
      }),
      0,
    );
    await expect(svc.refresh('rt')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const calls = prisma.refreshToken.updateMany.mock.calls.map(
      (c) => c[0].where,
    );
    // 첫 번째는 되살리기 시도, 그다음 두 번이 묶음 끊기
    expect(calls).toHaveLength(3);
    expect(calls[1].OR).toEqual([{ familyId: 'f1' }, { id: 'f1' }]);
    expect(calls[1].userId).toBeUndefined();
    expect(audit.log.mock.calls[0][0].action).toBe('auth.refresh-reuse');
  });

  it('같은 헌 토큰으로 막 되살린 요청이 있으면 동시 요청으로 보고 새로 준다', async () => {
    const old = token({
      revokedAt: new Date(Date.now() - 10 * 60_000),
      replacedById: 'c1',
    });
    const { svc, prisma } = setup(old, 0, {
      ...old,
      revokedAt: new Date(Date.now() - 2_000),
    });
    const t = await svc.refresh('rt');
    expect(t.accessToken).toBe('access');
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(1);
  });

  it('로그아웃으로 끊긴 토큰(만료를 당김)은 1분 안이라도 못 쓴다', async () => {
    const now = Date.now();
    const { svc, prisma } = setup(
      token({
        revokedAt: new Date(now - 1_000),
        expiresAt: new Date(now - 1_000),
      }),
    );
    await expect(svc.refresh('rt')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('비활성 사용자는 유예 중이어도 못 쓴다', async () => {
    const { svc, prisma } = setup(
      token({
        revokedAt: new Date(Date.now() - 1_000),
        user: { id: 'u1', kind: 'OWNER', active: false },
      }),
    );
    await expect(svc.refresh('rt')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });
});
