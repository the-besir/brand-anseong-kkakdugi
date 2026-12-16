import { Injectable } from '@nestjs/common';
import { kstDate } from '../common/kst';
import { StorageService } from '../files/storage.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from './routines.service';

const DAY = 86_400_000;
const dayDiff = (from: string, to: string) =>
  Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY,
  );

/** 특정 기능 모듈에 속하지 않는 루틴: 계약 만료 알림 · 오래된 기록 정리 */
@Injectable()
export class HousekeepingRoutines {
  constructor(
    routines: RoutinesService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
  ) {
    routines.define({
      key: 'contract.expiry',
      label: '가맹계약 만료 알림',
      desc: '가맹계약 만료 180 · 90 · 30 · 7일 전과 당일에 본사 관리자에게 알린다 (갱신 통지 기간: 만료 180~90일 전)',
      schedule: '0 9 * * *',
      run: () => this.contractExpiry(),
    });
    routines.define({
      key: 'housekeeping.cleanup',
      label: '오래된 기록 정리',
      desc: '끝난 작업 30일, 루틴 실행 기록 90일, 읽은 알림 90일, AI 본사 업무 첨부파일 90일이 지나면 지운다',
      schedule: '30 3 * * *',
      run: () => this.cleanup(),
    });
  }

  async contractExpiry() {
    const today = kstDate();
    const stores = await this.prisma.store.findMany({
      where: {
        type: { not: 'PARTNER' },
        status: { not: 'CLOSED' },
        contractEnd: { not: null },
      },
      select: { name: true, contractEnd: true },
    });
    const hits = stores
      .map((s) => ({
        name: s.name,
        end: s.contractEnd!.toISOString().slice(0, 10),
      }))
      .map((s) => ({ ...s, d: dayDiff(today, s.end) }))
      .filter((s) => [180, 90, 30, 7, 0].includes(s.d));
    for (const h of hits)
      await this.notifications.notifyHqAdmins({
        kind: 'contract.expiry',
        title: h.d
          ? `${h.name} 가맹계약 만료 D-${h.d}`
          : `${h.name} 가맹계약 오늘 만료`,
        body:
          h.d >= 90
            ? `만료일 ${h.end}. 갱신 거절 · 조건 변경은 만료 180~90일 전에 서면으로 통지해야 해요.`
            : `만료일 ${h.end}. 계약서 메뉴에서 갱신 계약을 준비하세요.`,
        link: '/contract',
      });
    return {
      checked: stores.length,
      notified: hits.length,
      status: hits.length ? 'ok' : 'skipped',
    };
  }

  async cleanup() {
    const now = Date.now();
    const [jobs, lookups, runs, notes] = await Promise.all([
      // 오픈업 조회(openub.area)는 상권 조회 기록이라 따로 1년 남긴다
      this.prisma.job.deleteMany({
        where: {
          kind: { not: 'openub.area' },
          status: { in: ['DONE', 'CANCELED'] },
          finishedAt: { lt: new Date(now - 30 * DAY) },
        },
      }),
      this.prisma.job.deleteMany({
        where: {
          kind: 'openub.area',
          createdAt: { lt: new Date(now - 365 * DAY) },
        },
      }),
      this.prisma.routineRun.deleteMany({
        where: { startedAt: { lt: new Date(now - 90 * DAY) } },
      }),
      this.prisma.notification.deleteMany({
        where: { readAt: { lt: new Date(now - 90 * DAY) } },
      }),
    ]);
    return {
      jobs: jobs.count + lookups.count,
      runs: runs.count,
      notifications: notes.count,
      attachments: await this.oldAttachments(now),
    };
  }

  /**
   * AI 본사 업무 지시 · 코멘트 첨부(비공개 저장소 office/…)는 90일이 지나면 저장소와 파일 기록에서 지운다.
   * 지시 · 코멘트 글은 남고, 지운 첨부는 화면에서 빠진다(서명 주소를 못 받음). 한 번에 1,000개씩.
   */
  private async oldAttachments(now: number) {
    let n = 0;
    for (let i = 0; i < 10; i++) {
      const L = await this.prisma.fileObject.findMany({
        where: {
          key: { startsWith: 'office/' },
          createdAt: { lt: new Date(now - 90 * DAY) },
        },
        select: { id: true, key: true },
        take: 100,
      });
      if (!L.length) break;
      const ok = await this.storage.remove(
        L.map((f) => f.key),
        this.storage.privateBucket,
      );
      if (!ok) break;
      n += (
        await this.prisma.fileObject.deleteMany({
          where: { id: { in: L.map((f) => f.id) } },
        })
      ).count;
    }
    return n;
  }
}
