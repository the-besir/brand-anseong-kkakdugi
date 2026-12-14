'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Card, Empty, Kpi } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dayLabel, man, pct } from '@/lib/format';

interface Dashboard {
  today: string;
  stores: { direct: number; franchise: number };
  latest: {
    date: string;
    total: number;
    lastWeekTotal: number;
    stores: { storeId: string; name: string; total: number; lastWeek: number | null; hall: number | null; delivery: number | null; takeout: number | null; lunch: number | null }[];
  } | null;
  monthToDate: number;
  ordersToday: number;
  pendingApprovals: number;
}

/** 브랜드 대시보드: 운영 매장, 최근 일매출(매장별), 이번 달 누적, 오늘 발주, 승인 대기 */
export default function DashboardPage() {
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api<Dashboard>('dashboard')
      .then(setD)
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <Card><Empty>{error}</Empty></Card>;
  if (!d) return <Card><Empty>불러오는 중…</Empty></Card>;
  const l = d.latest;
  const max = Math.max(1, ...(l?.stores.map((s) => s.total) ?? [1]));

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="grid g4">
        <Kpi label="운영 매장" value={`${d.stores.direct + d.stores.franchise}곳`} sub={`직영 ${d.stores.direct} · 가맹 ${d.stores.franchise}`} />
        <Kpi
          label={l ? `${dayLabel(l.date)} 매출` : '최근 매출'}
          value={l ? man(l.total) : '–'}
          sub={l ? `지난주 같은 요일 ${pct(l.total, l.lastWeekTotal) ?? '–'}` : '매출 기록 없음'}
        />
        <Kpi label={`${Number(d.today.slice(5, 7))}월 누적`} value={man(d.monthToDate)} sub="일매출 합계" />
        <Kpi label="승인 대기" value={`${d.pendingApprovals}건`} sub={`오늘 발주 ${d.ordersToday}건`} />
      </div>

      <Card title={l ? `${dayLabel(l.date)} 매장별 매출` : '매장별 매출'} right={<Link className="sm mut" href="/sales">매출 자세히 →</Link>}>
        {!l || l.stores.length === 0 ? (
          <Empty>매출 기록이 없어요.</Empty>
        ) : (
          <table>
            <thead>
              <tr>
                <th align="left">매장</th>
                <th align="right">매출</th>
                <th align="right">지난주 대비</th>
                <th align="right">홀</th>
                <th align="right">배달</th>
                <th align="right">포장</th>
                <th align="right">점심</th>
                <th style={{ width: '30%' }} />
              </tr>
            </thead>
            <tbody>
              {l.stores.map((s) => (
                <tr key={s.storeId}>
                  <td><b>{s.name}</b></td>
                  <td align="right"><b>{man(s.total, 1)}</b></td>
                  <td align="right" className={s.lastWeek && s.total >= s.lastWeek ? 'grn' : 'red'}>{pct(s.total, s.lastWeek) ?? '–'}</td>
                  <td align="right" className="mut">{man(s.hall, 1)}</td>
                  <td align="right" className="mut">{man(s.delivery, 1)}</td>
                  <td align="right" className="mut">{man(s.takeout, 1)}</td>
                  <td align="right" className="mut">{man(s.lunch, 1)}</td>
                  <td>
                    <div style={{ height: 8, borderRadius: 4, background: 'var(--acc)', opacity: 0.8, width: `${(s.total / max) * 100}%` }} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="xs mut" style={{ marginTop: 10 }}>
          지금은 기존 시트에서 옮긴 매출이에요. POS 자동 수집이 붙으면 오늘 실시간 매출이 여기에 나와요.
        </div>
      </Card>
    </div>
  );
}
