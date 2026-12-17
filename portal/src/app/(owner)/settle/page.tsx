'use client';

import { useEffect, useState } from 'react';
import { SkKpis, SkList, SkWrap } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { manK, won } from '@/lib/format';

type BStatus = 'ISSUED' | 'PAID' | 'PARTIAL' | 'OVERDUE' | 'DRAFT' | 'CANCELED';
interface Bill {
  id: string;
  no: string;
  kind: 'ROYALTY' | 'SUPPLY' | 'OPEN' | 'ETC';
  kindName: string;
  period: string;
  amount: number;
  paid: number;
  left: number;
  issuedAt: string | null;
  dueAt: string | null;
  status: BStatus;
  items: { name: string; amount: number }[];
  payments: { amount: number; paidAt: string }[];
}
interface Month {
  period: string;
  sales: number | null;
  royaltyEstimate: number | null;
  jetteSupply: number;
  appSupply: number;
  bills: Bill[];
}
interface Settle {
  bank: string | null;
  royaltyType: 'RATE' | 'FIXED' | 'NONE';
  royaltyValue: number | null;
  royaltyDueDay: number;
  receivable: number;
  months: Month[];
  bills: Bill[];
}

const ST: Record<BStatus, [string, string]> = {
  ISSUED: ['청구됨', 'r'],
  PARTIAL: ['일부 입금', 'y'],
  OVERDUE: ['기한 지남', 'r'],
  PAID: ['입금 완료', 'g'],
  DRAFT: ['준비 중', ''],
  CANCELED: ['취소', ''],
};
const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');

/** 정산 탭: 기존 점주앱 renderSettle (예상 로열티 · 미입금 · 월별 정산) */
export default function SettleTab() {
  const [d, setD] = useState<Settle | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<Settle>('owner/settle')
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, []);

  if (err) return <div className="card red">불러오지 못했어요: {err}</div>;
  // 받기 전: 로열티 · 미입금 칸 → 청구서 목록 모양
  if (!d)
    return (
      <SkWrap className="sk-page">
        <SkKpis n={2} />
        <SkList rows={4} avatar={false} />
      </SkWrap>
    );

  const cur = d.months[0];
  const rate = d.royaltyType === 'RATE' ? `${d.royaltyValue}%` : d.royaltyType === 'FIXED' ? '정액' : null;
  const unpaid = d.bills.filter((b) => b.left > 0);
  const royaltyOf = (m: Month) => {
    const b = m.bills.filter((x) => x.kind === 'ROYALTY');
    if (b.length)
      return {
        v: b.reduce((a, x) => a + x.amount, 0),
        tag: b.every((x) => x.status === 'PAID') ? ST.PAID : ST[b[0].status],
      };
    return { v: m.royaltyEstimate ?? 0, tag: [m.sales ? '예상' : '매출 기록 없음', ''] as [string, string] };
  };

  return (
    <div className="owner-pg">
      <div className="kgrid">
        <div className="card kk">
          <div className="l">{cur ? Number(cur.period.slice(5)) : ''}월 예상 로열티</div>
          <div className="v">{rate && cur?.royaltyEstimate != null ? `${manK(cur.royaltyEstimate)}원` : '—'}</div>
          <div className="s">{rate ? `지금까지 매출 × ${rate}` : '로열티 없음'}</div>
        </div>
        <div className="card kk">
          <div className="l">미입금 청구서</div>
          <div className={`v ${d.receivable ? 'red' : ''}`}>{d.receivable ? `${manK(d.receivable)}원` : '없음'}</div>
          <div className="s">{unpaid.length}건</div>
        </div>
      </div>

      {unpaid.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <b>입금할 청구서</b>
          {unpaid.map((b) => (
            <div key={b.id} className="row" style={{ padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
              <span className={`ot-tag ${ST[b.status][1]}`}>{ST[b.status][0]}</span>
              <span className="sm grow brk">
                {b.kindName} {b.period} <span className="xs mut">· 기한 {md(b.dueAt)}</span>
              </span>
              <b className="sm">{won(b.left)}</b>
            </div>
          ))}
          {d.bank && <div className="note brk" style={{ marginTop: 10 }}>입금 계좌: {d.bank}</div>}
        </div>
      )}

      <div className="card" style={{ marginTop: 12 }}>
        <div className="row wrap">
          <b className="grow">월별 정산</b>
          {rate && (
            <span className="xs mut">
              로열티 {rate} · 다음 달 {d.royaltyDueDay}일 납부
            </span>
          )}
        </div>
        {d.months.map((m, i) => {
          const r = royaltyOf(m);
          const etc = m.bills.filter((b) => b.kind !== 'ROYALTY');
          const etcSum = etc.reduce((a, b) => a + b.amount, 0);
          return (
            <details key={m.period} open={i < 2} style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <summary className="row" style={{ listStyle: 'none', cursor: 'pointer' }}>
                <b className="sm" style={{ width: 64 }}>
                  {m.period.slice(2).replace('-', '.')}
                </b>
                <span className="xs mut grow">매출 {m.sales ? manK(m.sales) : '—'}</span>
                <b className="sm">{won(r.v + etcSum)}</b>
              </summary>
              <div className="sm" style={{ marginTop: 8, lineHeight: 2 }}>
                {rate && (
                  <div className="row">
                    <span className="grow">
                      로열티 <span className={`ot-tag ${r.tag[1]}`}>{r.tag[0]}</span>
                    </span>
                    <b>{won(r.v)}</b>
                  </div>
                )}
                {etc.map((b) => (
                  <div key={b.id} className="row">
                    <span className="grow">
                      {b.kindName} <span className={`ot-tag ${ST[b.status][1]}`}>{ST[b.status][0]}</span>
                    </span>
                    <b>{won(b.amount)}</b>
                  </div>
                ))}
                {m.jetteSupply > 0 && (
                  <div className="row mut">
                    <span className="grow">
                      참고: 제때 발주 합계 <span className="xs">(제때에서 따로 정산)</span>
                    </span>
                    <span>{won(m.jetteSupply)}</span>
                  </div>
                )}
                {m.bills.map((b) => (
                  <div key={b.id} className="xs mut brk">
                    청구서 {b.no} · 발행 {b.issuedAt}
                    {b.dueAt ? ` · 기한 ${b.dueAt}` : ''}
                    {b.payments.length ? ` · 입금 ${b.payments.map((p) => p.paidAt).join(', ')}` : ''}
                  </div>
                ))}
              </div>
            </details>
          );
        })}
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        로열티는 본사가 청구서를 보내면 청구 금액, 아니면 POS 매출 × 요율로 계산한 예상값이에요. 제때 발주는 제때에서 따로 정산돼요. 금액이 다르면 요청 탭에서 알려 주세요.
      </div>
    </div>
  );
}
