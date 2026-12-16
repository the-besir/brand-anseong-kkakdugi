import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';

const DAY = 86_400_000;

function setup(row: object | null) {
  const prisma = {
    refreshToken: {
      findUnique: jest.fn().mockResolvedValue(row),
      update: jest.fn(),
      updateMany: jest.fn(),
      create: jest.fn(),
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

  it('오래전에 쓴 토큰이 다시 오면 도난으로 보고 모두 끊는다', async () => {
    const { svc, prisma, audit } = setup(
      token({ revokedAt: new Date(Date.now() - 10 * 60_000) }),
    );
    await expect(svc.refresh('rt')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledTimes(2);
    expect(audit.log).toHaveBeenCalled();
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
