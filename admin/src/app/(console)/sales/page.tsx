'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Empty, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { man } from '@/lib/format';

interface StoreCell {
  id: string;
  name: string;
  status: string;
  total: number;
}
interface Monthly {
  year: number;
  years: number[];
  rows: (StoreCell & { months: (number | null)[] })[];
  totals: number[];
}
interface Daily {
  month: string;
  days: number;
  rows: (StoreCell & { days: (number | null)[] })[];
  totals: number[];
}

const thisYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()).slice(0, 4));

/** 매출: 연도별 월 매출표(매장 × 월). 월을 누르면 그 달 일매출표 */
export default function SalesPage() {
  const [year, setYear] = useState(thisYear);
  const [m, setM] = useState<Monthly | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  const [d, setD] = useState<Daily | null>(null);

  useEffect(() => {
    setM(null);
    api<Monthly>(`sales/monthly?year=${year}`)
      .then(setM)
      .catch((e: Error) => toast(e.message));
  }, [year]);

  const openMonth = useCallback((ym: string) => {
    setMonth(ym);
    setD(null);
    api<Daily>(`sales/daily?month=${ym}`)
      .then(setD)
      .catch((e: Error) => toast(e.message));
  }, []);

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="seg" style={{ alignSelf: 'flex-start' }}>
        {(m?.years.length ? m.years : [thisYear]).map((y) => (
          <button key={y} className={y === year ? 'on' : ''} onClick={() => setYear(y)}>
            {y}년
          </button>
        ))}
      </div>

      <Card title={`${year}년 월 매출`} right={<span className="xs mut">단위 만원 · 월을 누르면 일별</span>}>
        {!m ? (
          <Empty>불러오는 중…</Empty>
        ) : m.rows.length === 0 ? (
          <Empty>{year}년 매출 기록이 없어요.</Empty>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th align="left">매장</th>
                  {Array.from({ length: 12 }, (_, i) => {
                    const ym = `${year}-${String(i + 1).padStart(2, '0')}`;
                    return (
                      <th key={i} align="right">
                        <a href="#" onClick={(e) => { e.preventDefault(); openMonth(ym); }} className={month === ym ? 'acc' : ''}>
                          {i + 1}월
                        </a>
                      </th>
                    );
                  })}
                  <th align="right">연 합계</th>
                </tr>
              </thead>
              <tbody>
                {m.rows.map((r) => (
                  <tr key={r.id} className={r.status === 'CLOSED' ? 'mut' : ''}>
                    <td>
                      <b>{r.name}</b>
                      {r.status === 'CLOSED' && <span className="tag" style={{ marginLeft: 6 }}>폐업</span>}
                    </td>
                    {r.months.map((v, i) => (
                      <td key={i} align="right">{v == null ? '' : man(v)}</td>
                    ))}
                    <td align="right"><b>{man(r.total)}</b></td>
                  </tr>
                ))}
                <tr>
                  <td><b>합계</b></td>
                  {m.totals.map((v, i) => (
                    <td key={i} align="right"><b>{v ? man(v) : ''}</b></td>
                  ))}
                  <td align="right"><b>{man(m.totals.reduce((a, v) => a + v, 0))}</b></td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {month && (
        <Card title={`${month.replace('-', '년 ')}월 일매출`} right={<span className="xs mut">단위 만원</span>}>
          {!d ? (
            <Empty>불러오는 중…</Empty>
          ) : d.rows.length === 0 ? (
            <Empty>이 달은 일별 매출 기록이 없어요(월 합계만 있어요).</Empty>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th align="left">매장</th>
                    {Array.from({ length: d.days }, (_, i) => (
                      <th key={i} align="right">{i + 1}</th>
                    ))}
                    <th align="right">합계</th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.id}>
                      <td><b>{r.name}</b></td>
                      {r.days.map((v, i) => (
                        <td key={i} align="right" className="xs">{v == null ? '' : (v / 10_000).toFixed(0)}</td>
                      ))}
                      <td align="right"><b>{man(r.total)}</b></td>
                    </tr>
                  ))}
                  <tr>
                    <td><b>합계</b></td>
                    {d.totals.map((v, i) => (
                      <td key={i} align="right" className="xs"><b>{v ? (v / 10_000).toFixed(0) : ''}</b></td>
                    ))}
                    <td align="right"><b>{man(d.totals.reduce((a, v) => a + v, 0))}</b></td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
