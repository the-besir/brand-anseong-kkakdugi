import { Injectable } from '@nestjs/common';
import { dbDate, kstDate } from '../common/kst';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { BillingService } from './billing.service';

const prevYm = (ymd: string) => {
  const [y, m] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};
const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

/**
 * 회계 루틴. 청구서 발행은 점주에게 바로 알림이 가서 자동으로 하지 않고, 본사에 준비됐다고 알린다.
 */
@Injectable()
export class BillingRoutines {
  constructor(
    routines: RoutinesService,
    private readonly billing: BillingService,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {
    routines.define({
      key: 'royalty.ready',
      phase2: true,
      label: '로열티 청구 준비 알림',
      desc: '매월 1일, 전월 매출이 확정되면(09:30) 아직 청구하지 않은 가맹점 로열티 합계를 본사 관리자에게 알린다. 발행은 회계 › 로열티 청구에서 본사가 한다',
      schedule: '30 9 1 * *',
      run: () => this.royaltyReady(),
    });
    routines.define({
      key: 'billing.overdue',
      phase2: true,
      label: '미납 알림',
      desc: '매일 09:00, 어제 납부 기한이 지난 청구서를 본사 관리자에게 알린다 (점주에게는 보내지 않는다)',
      schedule: '0 9 * * *',
      run: () => this.overdue(),
    });
  }

  async royaltyReady() {
    const period = prevYm(kstDate());
    const { rows } = await this.billing.royaltyRows(period);
    const todo = rows.filter((r) => !r.bill && (r.amount ?? 0) > 0);
    const noSales = rows.filter((r) => !r.bill && r.sales == null).length;
    if (!todo.length && !noSales) return { period, status: 'skipped' };
    const total = todo.reduce((a, r) => a + (r.amount ?? 0), 0);
    await this.notifications.notifyHqAdmins({
      kind: 'royalty.ready',
      title: `${period.replace('-', '년 ')}월 로열티 청구 준비: ${todo.length}곳 ${won(total)}`,
      body: noSales
        ? `매출이 없는 가맹점 ${noSales}곳은 매출을 확인해 주세요.`
        : '회계 › 로열티 청구에서 확인하고 발행하세요.',
      link: '/acct',
    });
    return { period, stores: todo.length, total, noSales };
  }

  async overdue() {
    const today = kstDate();
    const y = new Date(dbDate(today).getTime() - 86_400_000);
    const bills = await this.prisma.billing.findMany({
      where: { status: { in: ['ISSUED', 'PARTIAL'] }, dueAt: y },
      include: {
        store: { select: { name: true } },
        payments: { select: { amount: true } },
      },
    });
    if (!bills.length) return { status: 'skipped' };
    const left = bills.map(
      (b) => b.amount - b.payments.reduce((a, p) => a + p.amount, 0),
    );
    await this.notifications.notifyHqAdmins({
      kind: 'billing.overdue',
      title: `납부 기한 지난 청구서 ${bills.length}건 · ${won(left.reduce((a, b) => a + b, 0))}`,
      body: bills
        .map((b, i) => `${b.store.name} ${b.no} ${won(left[i])}`)
        .join('\n'),
      link: '/acct',
    });
    return { bills: bills.length };
  }
}
