import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PushService } from './push.service';

export interface NewNotification {
  kind: string;
  title: string;
  body?: string;
  link?: string;
}

/** 앱 안 알림함 + 앱 푸시(같은 내용을 본사 · 점주 앱 기기로). 문자 발송은 이후 단계에서 붙인다. */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly push: PushService,
  ) {}

  async notifyUsers(userIds: string[], n: NewNotification) {
    if (!userIds.length) return;
    await this.prisma.notification.createMany({
      data: userIds.map((userId) => ({ userId, ...n })),
    });
    // 푸시는 기다리지 않는다 (느린 APNs · FCM 이 화면 응답을 늦추지 않게, 실패해도 알림함에는 남아 있다)
    void this.push.send(userIds, n).catch(() => undefined);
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

  /** 운영사(더비서 OPERATOR) 계정에만: 맥미니 · 오픈업처럼 브랜드가 손댈 수 없는 운영 일 */
  async notifyOperators(n: NewNotification) {
    const ops = await this.prisma.user.findMany({
      where: { kind: 'OPERATOR', active: true },
      select: { id: true },
    });
    await this.notifyUsers(
      ops.map((a) => a.id),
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
