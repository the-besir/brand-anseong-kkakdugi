'use client';

import '../../contract/v2/form-n.css';
import '../../contract/v2/detail-n.css';
import './acct-exp-n.css';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, SkBlock, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { Ask, ContractDialog } from '../../contract/v2/dialog-n';
import { won } from '@/lib/format';
import { printBill } from '../bill-print';
import { kstToday } from '../shared';
import type { BillModalProps } from './acct-n';
import { wonS } from './acct-kit';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 청구서 창 2차 (옛 page.tsx BillModal 과 같은 API · 같은 값 · 같은 안내 문구)
 *   왼쪽: 남은 금액(받은 몫 막대) → 청구 내용 → 입금 기록 → 입금 확인 칸
 *   오른쪽: 점주에게 보낼 안내 문구 + 복사
 *   버튼 줄: [청구 취소 · 입금 확인 되돌리기(글자)] 입금 계좌 안내 … [닫기] [입금 확인]
 *   옛 confirm() 두 개는 버튼 줄에서 한 번 더 묻기(Ask)로 바꿨다.
 * ===================================================================== */

type Kind = 'ROYALTY' | 'SUPPLY' | 'OPEN' | 'ETC';
type BStatus = 'DRAFT' | 'ISSUED' | 'PAID' | 'PARTIAL' | 'CANCELED' | 'OVERDUE';
interface Bill {
  id: string;
  no: string;
  amount: number;
  paid: number;
  dueAt: string | null;
  status: BStatus;
  kind: Kind;
  kindName: string;
  storeId: string;
  storeName: string;
  ownerName: string | null;
  period: string;
  left: number;
  issuedAt: string | null;
  memo: string | null;
  items: { name: string; amount: number; taxable: boolean }[];
  payments: { amount: number; paidAt: string; memo: string | null }[];
  doc?: {
    bizName: string | null;
    bizNo: string | null;
    bizOwner: string | null;
    bizAddress: string | null;
    ownerPhone: string | null;
    ownerEmail: string | null;
    hqBizNo: string | null;
    bank: string | null;
  };
  ownerAccounts?: number;
  sentAt?: string[];
}

const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');
const dLabel = (ymd: string | null) => (ymd ? `${ymd.slice(0, 4)}년 ${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일` : '—');

/** 옛 StatusTag 와 같은 갈래 · 같은 글, 색만 2차 상태 이름표로 */
function BillLv({ b }: { b: Bill }) {
  if (b.status === 'PAID') return <span className="tb-lv is-ok">입금 완료</span>;
  if (b.status === 'CANCELED') return <span className="tb-lv">취소</span>;
  if (b.status === 'PARTIAL') return <span className="tb-lv is-warn">일부 입금 · {wonS(b.amount - b.paid)} 남음</span>;
  if (b.status === 'OVERDUE') return <span className="tb-lv is-risk">연체 · 기한 {md(b.dueAt)}</span>;
  return <span className="tb-lv is-warn">청구 · 기한 {md(b.dueAt)}</span>;
}

/** 점주에게 보낼 안내 문구 (옛 화면과 한 글자도 다르지 않게) */
const textOf = (b: Bill, bank: string | null) => `[안성깍두기] ${b.storeName} ${b.kindName} 청구 안내

${b.ownerName ? `${b.ownerName} 점주님, ` : ''}${b.kindName} 청구서를 보내드립니다.

■ 청구번호: ${b.no}
■ 청구 내용: ${b.kind === 'SUPPLY' ? `${b.period} 발주 ${b.items.length}건` : b.items.map((i) => i.name).join(', ')}
■ 청구 금액: ${won(b.amount)} (부가세 포함)
■ 납부 기한: ${b.dueAt ?? ''}
■ 입금 계좌: ${b.doc?.bank || bank || '(본사에 문의)'}`;

type AskKind = 'cancel' | 'unpay';

export function BillN({ id, canWrite, bank, onClose, onChanged }: BillModalProps) {
  const [b, setB] = useState<Bill | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  const [pay, setPay] = useState({ paidAt: kstToday(), amount: '' });
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<AskKind | null>(null);

  useEffect(() => {
    let dead = false;
    setErr('');
    api<Bill>(`billing/bills/${id}`)
      .then((r) => !dead && setB(r))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [id, again]);

  const run = async (fn: () => Promise<Bill>, msg: string) => {
    setBusy(true);
    try {
      setB(await fn());
      toast(msg);
      onChanged();
      // 같은 금액이 두 번 들어가지 않게 적은 금액을 비운다
      setPay((p) => ({ ...p, amount: '' }));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
      setAsk(null);
    }
  };

  // 불러오는 중 · 못 불러옴: 옛 창은 아무것도 안 그렸다. 2차는 같은 틀 안에서 알려 준다
  if (!b)
    return (
      <ContractDialog
        title="청구서"
        size="m"
        onClose={onClose}
        footer={
          <>
            {err ? (
              <button type="button" className="tb-btn" onClick={() => setAgain((x) => x + 1)}>
                다시 불러오기
              </button>
            ) : null}
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
          </>
        }
      >
        {err ? (
          <div className="tb-bill-err" role="alert">
            <p className="t">청구서를 불러오지 못했어요</p>
            <p className="d">{err}</p>
          </div>
        ) : (
          <SkBlock lines={6} label="청구서를 불러오는 중" />
        )}
      </ContractDialog>
    );

  const text = textOf(b, bank);
  const canceled = b.status === 'CANCELED';
  const canPay = canWrite && b.left > 0 && !canceled;
  const paidSum = b.payments.reduce((a, p) => a + p.amount, 0);
  const payN = pay.amount ? Number(pay.amount) : 0;
  const over = payN > b.left;
  const doPay = () =>
    void run(() => api(`billing/bills/${b.id}/pay`, { body: { paidAt: pay.paidAt, amount: pay.amount ? Number(pay.amount) : undefined } }), '입금 확인했어요');
  const copy = () =>
    void navigator.clipboard.writeText(text).then(
      () => toast('안내 문구를 복사했어요'),
      () => toast('복사하지 못했어요'),
    );

  const phone = (b.doc?.ownerPhone ?? '').replace(/[^\d]/g, '');
  const email = b.doc?.ownerEmail ?? '';
  const subject = `[안성깍두기] ${b.storeName} ${b.kindName} 청구서 (${b.period})`;
  const sendApp = () =>
    confirm(`${b.storeName} 점주 앱으로 이 청구서 알림을 보낼까요?`) &&
    void run(() => api(`billing/bills/${b.id}/send`, { method: 'POST' }), '점주 앱으로 보냈어요');

  const askText: Record<AskKind, ReactNode> = {
    cancel: '이 청구서를 취소할까요? 기록은 남고 미수금에서 빠져요.',
    unpay: '입금 기록을 지우고 청구 상태로 되돌릴까요?',
  };
  const go = () => {
    if (ask === 'cancel') void run(() => api(`billing/bills/${b.id}/cancel`, { method: 'POST' }), '취소했어요');
    else if (ask === 'unpay') void run(() => api(`billing/bills/${b.id}/unpay`, { method: 'POST' }), '되돌렸어요');
  };

  const footer = ask ? (
    <Ask tone="risk" text={askText[ask]} go={ask === 'cancel' ? '청구 취소' : '되돌리기'} onGo={go} onBack={() => setAsk(null)} busy={busy} />
  ) : (
    <>
      {canWrite && !canceled && b.payments.length === 0 ? (
        <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk('cancel')} disabled={busy}>
          청구 취소
        </button>
      ) : null}
      {canWrite && b.payments.length > 0 ? (
        <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk('unpay')} disabled={busy}>
          입금 확인 되돌리기
        </button>
      ) : null}
      <p className="tb-contract-dlg-hint">{bank ? `입금 계좌 ${bank}` : '입금 계좌는 회계 설정에서 넣어요'}</p>
      <button type="button" className="tb-btn" onClick={onClose}>
        닫기
      </button>
      {canPay ? (
        <button type="button" className="tb-btn tb-btn-pri" onClick={doPay} disabled={busy}>
          {busy ? '하는 중…' : payN && payN < b.left ? `${wonS(payN)} 입금 확인` : '입금 확인'}
        </button>
      ) : null}
    </>
  );

  const sumL = canceled ? '취소한 청구 금액' : b.left > 0 ? '남은 금액' : '다 받았어요';
  const sumV = canceled ? b.amount : b.left > 0 ? b.left : b.amount;
  const pct = b.amount > 0 ? Math.min(100, Math.max(0, (paidSum / b.amount) * 100)) : 0;

  return (
    <ContractDialog
      title={`${b.storeName} ${b.kindName} 청구서`}
      note={
        <span className="tb-bill-note">
          <BillLv b={b} />
          <span>{b.no}</span>
          <span>{b.period}분</span>
        </span>
      }
      size="m"
      persist={!!pay.amount}
      onClose={onClose}
      footer={footer}
    >
      <div className="tb-bill">
        <div className="tb-bill-main">
          {/* 얼마가 남았나: 옛 표의 맨 아래 '남은 금액' 줄을 맨 위로 */}
          <section className={`tb-bill-sum ${canceled ? 'is-off' : ''}`}>
            <p className="l">{sumL}</p>
            <p className={`v ${!canceled && b.left > 0 && b.status === 'OVERDUE' ? 'is-risk' : ''}`}>{wonS(sumV)}</p>
            {!canceled ? (
              <div className="tb-bill-bar" role="img" aria-label={`청구 ${wonS(b.amount)} 중 ${wonS(paidSum)} 받음`}>
                <i style={{ width: `${pct.toFixed(1)}%` }} />
              </div>
            ) : (
              <p className="tb-bill-off">기록은 남고 미수금에서 빠졌어요</p>
            )}
            <dl className="tb-bill-kv">
              <div>
                <dt>청구 금액</dt>
                <dd>{wonS(b.amount)}</dd>
              </div>
              <div>
                <dt>받은 돈</dt>
                <dd>{wonS(paidSum)}</dd>
              </div>
              <div>
                <dt>납부 기한</dt>
                <dd className={b.status === 'OVERDUE' ? 'is-risk' : ''}>{dLabel(b.dueAt)}</dd>
              </div>
              <div>
                <dt>발행일</dt>
                <dd>{dLabel(b.issuedAt)}</dd>
              </div>
              {b.ownerName ? (
                <div>
                  <dt>점주</dt>
                  <dd>{b.ownerName}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="tb-contract-fsec">
            <header>
              <h3>청구 내용</h3>
              <p>{b.items.length}건 · 부가세 포함</p>
            </header>
            <ul className="tb-bill-lines">
              {b.items.map((i, k) => (
                <li key={k}>
                  <span className="n">
                    {i.name}
                    {!i.taxable ? <em>세금계산서 제외</em> : null}
                  </span>
                  <b>{wonS(i.amount)}</b>
                </li>
              ))}
              <li className="is-tot">
                <span className="n">합계 (부가세 포함)</span>
                <b>{wonS(b.amount)}</b>
              </li>
            </ul>
          </section>

          {b.payments.length ? (
            <section className="tb-contract-fsec">
              <header>
                <h3>입금 기록</h3>
                <p>{b.payments.length}건</p>
              </header>
              <ul className="tb-bill-lines is-pay">
                {b.payments.map((p, k) => (
                  <li key={k}>
                    <span className="n">
                      {dLabel(p.paidAt)} 입금
                      {p.memo ? <em>{p.memo}</em> : null}
                    </span>
                    <b>−{wonS(p.amount)}</b>
                  </li>
                ))}
                {!canceled ? (
                  <li className="is-tot">
                    <span className="n">남은 금액</span>
                    <b className={b.left > 0 ? 'is-risk' : ''}>{wonS(b.left)}</b>
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}

          {canPay ? (
            <section className="tb-contract-fsec">
              <header>
                <h3>입금 확인</h3>
                <p>통장에 들어온 걸 보고 적어요</p>
              </header>
              <div className="tb-contract-fgrid">
                <label className="tb-contract-fl">
                  <span>입금일</span>
                  <DateField ariaLabel="낸 날" value={pay.paidAt} onChange={(v) => setPay({ ...pay, paidAt: v })} />
                </label>
                <label className="tb-contract-fl">
                  <span>받은 금액</span>
                  <span className="tb-accte-won">
                    <input
                      className={`tb-in ${over ? 'is-warn' : ''}`}
                      inputMode="numeric"
                      placeholder={`${b.left.toLocaleString('ko-KR')} (전액)`}
                      value={pay.amount ? Number(pay.amount).toLocaleString('ko-KR') : ''}
                      onChange={(e) => setPay({ ...pay, amount: e.target.value.replace(/\D/g, '') })}
                      onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && !busy && doPay()}
                    />
                    <em>원</em>
                  </span>
                </label>
              </div>
              <p className={`tb-bill-help ${over ? 'is-warn' : ''}`}>
                {over ? `남은 금액(${wonS(b.left)})보다 많아요. 맞는지 한 번 더 봐 주세요.` : '금액을 비우면 남은 금액 전부로 처리해요. 일부만 들어왔으면 받은 금액을 넣어 주세요.'}
              </p>
            </section>
          ) : null}
        </div>

        <aside className="tb-bill-msg" aria-label="점주에게 보낼 안내 문구">
          <header>
            <h3>점주에게 보낼 안내 문구</h3>
            <button type="button" className="tb-btn is-s" onClick={copy}>
              <Icon name="copy" size={16} />
              복사
            </button>
          </header>
          <textarea className="tb-in" readOnly rows={14} value={text} aria-label="안내 문구" />
          <div className="tb-bill-send">
            <button type="button" className="tb-btn is-s" onClick={() => printBill(b, bank)}>
              인쇄 · PDF
            </button>
            {canWrite && !canceled ? (
              <button type="button" className="tb-btn is-s" disabled={busy || !b.ownerAccounts} onClick={sendApp}>
                점주 앱 알림
              </button>
            ) : null}
            {!canceled ? (
              <>
                <a
                  className="tb-btn is-s"
                  aria-disabled={!phone}
                  style={phone ? undefined : { opacity: 0.5 }}
                  href={phone ? `sms:${phone}?&body=${encodeURIComponent(text)}` : undefined}
                  onClick={(e) => {
                    if (!phone) {
                      e.preventDefault();
                      toast('매장 정보에 점주 휴대폰 번호가 없어요');
                    }
                  }}
                >
                  문자
                </a>
                <a
                  className="tb-btn is-s"
                  aria-disabled={!email}
                  style={email ? undefined : { opacity: 0.5 }}
                  href={email ? `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : undefined}
                  onClick={(e) => {
                    if (!email) {
                      e.preventDefault();
                      toast('매장 정보에 점주 이메일이 없어요');
                    }
                  }}
                >
                  메일
                </a>
              </>
            ) : null}
          </div>
          <p>
            {b.ownerAccounts ? `[점주 앱 알림]은 점주 앱 계정 ${b.ownerAccounts}개로 알림 · 푸시를 다시 보내요(발행할 때 한 번 갔어요).` : '이 매장에 연결된 점주 앱 계정이 없어요.'} 문자 · 메일은
            이 문구로 문자 · 메일 앱을 열어요. PDF 는 [인쇄 · PDF]에서 저장해 붙여요.
            {b.sentAt?.length ? ` 다시 보낸 날: ${b.sentAt.map((t) => md(t.slice(0, 10))).join(', ')}` : ''}
          </p>
        </aside>
      </div>
    </ContractDialog>
  );
}
