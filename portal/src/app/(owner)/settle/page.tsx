'use client';

import { useEffect, useState } from 'react';
import { SkKpis, SkList, SkWrap } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { Icon } from '@the-besir/ui';
import { LoadFail, PageH, Sec, St, type Tone } from '@/components/on';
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

const ST: Record<BStatus, [string, Tone]> = {
  ISSUED: ['청구됨', 'info'],
  PARTIAL: ['일부 입금', 'warning'],
  OVERDUE: ['기한 지남', 'danger'],
  PAID: ['입금 완료', 'success'],
  DRAFT: ['준비 중', 'neutral'],
  CANCELED: ['취소', 'neutral'],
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

  if (err) return <LoadFail msg={err} />;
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
    return { v: m.royaltyEstimate ?? 0, tag: [m.sales ? '예상' : '매출 기록 없음', 'neutral'] as [string, Tone] };
  };

  const mon = cur ? Number(cur.period.slice(5)) : null;

  return (
    <div className="on-pg">
      <PageH title="정산" sub={rate ? `로열티 ${rate} · 다음 달 ${d.royaltyDueDay}일 납부` : '로열티 없음'} />

      <div className="on-hero">
        <div className="on-hero-l">{mon ? `${mon}월 ` : ''}예상 로열티</div>
        <div className="on-hero-v">
          {rate && cur?.royaltyEstimate != null ? (
            <>
              {manK(cur.royaltyEstimate)}
              <small>원</small>
            </>
          ) : (
            '없음'
          )}
        </div>
        <p className="on-hero-s">{rate ? `지금까지 매출 × ${rate}` : '이 매장은 로열티를 내지 않아요'}</p>
        <dl className="on-hero-2">
          <div>
            <dt>미입금 청구서</dt>
            <dd className={d.receivable ? 'is-danger' : undefined}>
              {d.receivable ? `${manK(d.receivable)}원` : '없음'}
              {unpaid.length > 0 && <small>{unpaid.length}건</small>}
            </dd>
          </div>
          <div>
            <dt>{mon ? `${mon}월 ` : ''}매출</dt>
            <dd>{cur?.sales ? `${manK(cur.sales)}원` : '기록 없음'}</dd>
          </div>
        </dl>
      </div>

      {unpaid.length > 0 && (
        <Sec title="입금할 청구서">
          <div className="on-list">
            {unpaid.map((b) => (
              <div key={b.id} className="on-li">
                <div className="on-li-x">
                  <div className="on-order-h">
                    <St tone={ST[b.status][1]}>{ST[b.status][0]}</St>
                    <span className="on-li-n">{b.kindName}</span>
                  </div>
                  <div className="on-li-s" style={{ marginTop: 4 }}>
                    {b.period} · 기한 {md(b.dueAt)}
                  </div>
                </div>
                <div className="on-li-v">{won(b.left)}</div>
              </div>
            ))}
          </div>
          {d.bank && (
            <div className="on-note" style={{ marginTop: 16 }}>
              <div className="on-note-h">입금 계좌</div>
              {d.bank}
            </div>
          )}
        </Sec>
      )}

      <Sec title="월별 정산" note="로열티는 본사 청구서가 있으면 청구 금액, 없으면 POS 매출 × 요율로 계산한 예상값이에요.">
        <div className="on-list">
          {d.months.map((m, i) => {
            const r = royaltyOf(m);
            const etc = m.bills.filter((b) => b.kind !== 'ROYALTY');
            const etcSum = etc.reduce((a, b) => a + b.amount, 0);
            return (
              <details key={m.period} className="on-det" open={i < 1}>
                <summary>
                  <div className="on-li-x">
                    <div className="on-li-n">
                      {m.period.slice(0, 4)}년 {Number(m.period.slice(5))}월
                    </div>
                    <div className="on-li-s">매출 {m.sales ? `${manK(m.sales)}원` : '기록 없음'}</div>
                  </div>
                  <div className="on-li-v">{won(r.v + etcSum)}</div>
                  <span className="on-chev">
                    <Icon name="chevD" size={16} />
                  </span>
                </summary>
                <div className="on-det-b">
                  {rate && (
                    <div className="on-kv">
                      <span>
                        로열티 <St tone={r.tag[1]}>{r.tag[0]}</St>
                      </span>
                      <b>{won(r.v)}</b>
                    </div>
                  )}
                  {etc.map((b) => (
                    <div key={b.id} className="on-kv">
                      <span>
                        {b.kindName} <St tone={ST[b.status][1]}>{ST[b.status][0]}</St>
                      </span>
                      <b>{won(b.amount)}</b>
                    </div>
                  ))}
                  {m.jetteSupply > 0 && (
                    <div className="on-kv is-mut">
                      <span>참고: 제때 발주 합계 (제때에서 따로 정산)</span>
                      <b>{won(m.jetteSupply)}</b>
                    </div>
                  )}
                  {m.bills.map((b) => (
                    <p key={b.id} className="on-cap">
                      청구서 {b.no} · 발행 {b.issuedAt}
                      {b.dueAt ? ` · 기한 ${b.dueAt}` : ''}
                      {b.payments.length ? ` · 입금 ${b.payments.map((p) => p.paidAt).join(', ')}` : ''}
                    </p>
                  ))}
                </div>
              </details>
            );
          })}
        </div>
        <p className="on-cap" style={{ marginTop: 16 }}>
          제때 발주는 제때에서 따로 정산돼요. 금액이 다르면 요청 탭에서 알려 주세요.
        </p>
      </Sec>
    </div>
  );
}
