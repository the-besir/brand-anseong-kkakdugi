import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface NewNotification {
  kind: string;
  title: string;
  body?: string;
  link?: string;
}

/** 앱 안 알림함. 푸시·문자 발송은 이후 단계에서 여기에 붙인다. */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notifyUsers(userIds: string[], n: NewNotification) {
    if (!userIds.length) return;
    await this.prisma.notification.createMany({
      data: userIds.map((userId) => ({ userId, ...n })),
    });
  }

  /** 대표(본사 ADMIN) 전원에게 */
  async notifyHqAdmins(n: NewNotification) {
    const admins = await this.prisma.user.findMany({
      where: { kind: 'HQ', hqRole: 'ADMIN', active: true },
      select: { id: true },
    });
    await this.notifyUsers(
      admins.map((a) => a.id),
      n,
    );
  }

  /** 매장에 연결된 점주 전원에게 */
  async notifyStoreOwners(storeIds: string[], n: NewNotification) {
    if (!storeIds.length) return;
    const members = await this.prisma.storeMember.findMany({
      where: {
        storeId: { in: storeIds },
        user: { kind: 'OWNER', active: true },
      },
      select: { userId: true },
    });
    await this.notifyUsers([...new Set(members.map((m) => m.userId))], n);
  }

  list(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async markRead(userId: string, ids?: string[]) {
    await this.prisma.notification.updateMany({
      where: {
        userId,
        readAt: null,
        ...(ids?.length ? { id: { in: ids } } : {}),
      },
      data: { readAt: new Date() },
    });
  }
}
