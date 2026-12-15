import { BadRequestException, Injectable, OnModuleInit } from '@nestjs/common';
import type { Approval } from '@prisma/client';
import { ApprovalsService } from '../approvals/approvals.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';

const KIND = 'account.delete';

/**
 * 계정 삭제 (App Store 5.1.1(v), Google Play 계정 삭제 정책).
 * 본인이 요청하면 승인함에 올라가고, 본사가 승인하면 계정을 닫고 개인정보를 지운다.
 * 매장 · 발주 · 정산 · 계약 기록은 매장 기준이라 남는다 (전자상거래법 · 세법 보관 기간).
 */
@Injectable()
export class AccountService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly approvals: ApprovalsService,
    private readonly audit: AuditService,
  ) {}

  onModuleInit() {
    this.approvals.registerHandler(KIND, (a) => this.execDelete(a));
  }

  /** 처리 전인 내 요청 (없으면 null) */
  pending(user: AuthUser) {
    return this.prisma.approval.findFirst({
      where: { kind: KIND, refId: user.id, status: 'PENDING' },
      select: { id: true, createdAt: true },
    });
  }

  async request(user: AuthUser, reason?: string) {
    const open = await this.pending(user);
    if (open) return open;
    if (user.kind === 'HQ' && user.hqRole === 'ADMIN') {
      const admins = await this.prisma.user.count({
        where: { kind: 'HQ', hqRole: 'ADMIN', active: true },
      });
      if (admins <= 1) {
        throw new BadRequestException(
          '대표 계정이 하나뿐이라 삭제할 수 없어요. 다른 대표 계정을 먼저 만들어 주세요.',
        );
      }
    }
    const who = user.kind === 'OWNER' ? '점주' : '본사';
    const a = await this.approvals.request({
      kind: KIND,
      title: `계정 삭제 요청: ${user.name} (${who})`,
      payload: {
        userId: user.id,
        name: user.name,
        kind: user.kind,
        reason: reason?.trim() || null,
      },
      refType: 'user',
      refId: user.id,
      storeId: user.storeIds[0],
      requestedBy: user.id,
    });
    await this.audit.log({
      actor: { id: user.id, kind: user.kind },
      action: 'account.delete.request',
      target: 'user',
      targetId: user.id,
    });
    return { id: a.id, createdAt: a.createdAt };
  }

  /** 승인되면 실행: 로그인 막기, 개인정보 지우기, 세션 · 권한 · 매장 연결 · 기기 · 알림 삭제 */
  private async execDelete(a: Approval) {
    const userId = a.refId;
    if (!userId) throw new Error('삭제할 계정이 없어요.');
    await this.prisma.$transaction([
      this.prisma.refreshToken.deleteMany({ where: { userId } }),
      this.prisma.menuPermission.deleteMany({ where: { userId } }),
      this.prisma.storeMember.deleteMany({ where: { userId } }),
      this.prisma.pushDevice.deleteMany({ where: { userId } }),
      this.prisma.notification.deleteMany({ where: { userId } }),
      this.prisma.user.update({
        where: { id: userId },
        data: {
          name: '삭제된 사용자',
          email: null,
          username: null,
          password: null,
          phone: null,
          phoneHash: null,
          canApprove: false,
          active: false,
        },
      }),
    ]);
    await this.audit.log({
      action: 'account.delete',
      target: 'user',
      targetId: userId,
    });
    return { deletedAt: new Date().toISOString() };
  }
}
