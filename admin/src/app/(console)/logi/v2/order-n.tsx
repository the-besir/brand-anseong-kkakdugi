'use client';

import { useState } from 'react';
import { Icon, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { LogiDialog } from './dialog-n';
import { ST_LABEL, ST_TONE, dayL, fmt, hhmm, hourL, isDead, itemsLine, won, type Cutoff, type Order, type Status } from './data';

/* =====================================================================
 * 발주 한 건 (오늘 발주 · 발주 내역이 같이 쓴다). 옛 OrderRow 와 같은 API · 같은 처리:
 *   - 확정 · 출고 · 배송 완료: PATCH orders/:id/status  (앱 발주만, 취소된 것 빼고)
 *   - 반려: 사유를 받아 같은 API 에 note 로 (점주에게 보인다)
 *   - 대리 취소: 오늘 마감 전 · 접수/확정 상태만  POST orders/:id/cancel
 *   - 기록 삭제: 취소 · 반려된 앱 발주만  DELETE orders/:id
 *   - 제때 발주는 읽기만 (제때에서 처리)
 * 한 줄: 상태 · 매장(시각 · 주문번호) · 품목 요약(메모) · 금액 · 다음 단계 버튼 하나.
 * 단계 되돌리기 · 반려 · 대리 취소 · 기록 삭제는 줄을 펼치면 보인다 (드문 일이라 뒤로).
 * ===================================================================== */

const STEPS = ['CONFIRMED', 'SHIPPED', 'DELIVERED'] as const;
const NEXT: Partial<Record<Status, Status>> = { SUBMITTED: 'CONFIRMED', CONFIRMED: 'SHIPPED', SHIPPED: 'DELIVERED' };

export function StTag({ s }: { s: Status }) {
  const t = ST_TONE[s];
  return <span className={`tb-lv ${t === 'new' ? 'tb-logi-lv-new' : t ? `is-${t}` : ''}`}>{ST_LABEL[s]}</span>;
}

export function OrderN({
  o,
  canWrite,
  cutoff,
  onChanged,
  showDate,
}: {
  o: Order;
  canWrite: boolean;
  cutoff: Cutoff | null;
  onChanged: () => void;
  /** 매장별 묶음 안: 매장 이름 대신 날짜를 큰 글로 */
  showDate?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState<null | 'reject' | 'cancel' | 'delete'>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const app = o.source === 'DIRECT';
  const dead = isDead(o);
  const proxy = o.by.includes('대리');
  const cancelable = app && !!cutoff?.open && o.orderDate === cutoff.today && (o.status === 'SUBMITTED' || o.status === 'CONFIRMED');
  const next = app && canWrite ? NEXT[o.status] : undefined;
  const name = storeShort(o.storeName ?? '');

  const run = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      toast(msg);
      setAsk(null);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setStatus = (status: Status, n?: string) =>
    void run(() => api(`orders/${o.id}/status`, { method: 'PATCH', body: { status, note: n } }), `${ST_LABEL[status]} 처리했어요`);

  // 큰 글: 매장 이름. 매장으로 묶은 목록(showDate)에서는 매장 이름이 묶음 머리에 있으니 날짜를 크게
  // 작은 글: 앱 발주는 시각 · 주문번호, 제때 발주는 들어온 시각이 따로 없어서 주문번호만
  const title = showDate ? dayL(o.orderDate) : name;
  const meta = [app ? hhmm(o.createdAt) : '', o.no ?? '번호 없음'].filter(Boolean).join(' · ');

  return (
    <li className={`tb-logi-o ${open ? 'is-open' : ''} ${dead ? 'is-dead' : ''}`}>
      <div className="tb-logi-o-m">
        <span className="tb-logi-o-t">
          <StTag s={o.status} />
        </span>
        <div className="tb-logi-o-s">
          <p className="n">
            <span>{title}</span>
            {o.type === 'RETURN' ? <TbTag tone="warn">반품</TbTag> : null}
            {!app ? <TbTag>제때</TbTag> : proxy ? <TbTag tone="info">본사 대리</TbTag> : null}
          </p>
          <p className="m">{meta}</p>
        </div>
        <button type="button" className="tb-logi-o-i" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="t">
            {/* 넓으면 품목 둘, 900 미만이면 하나 + 외 N개 (CSS 가 고른다) */}
            <span className="tb-logi-o-l">{itemsLine(o, 2)}</span>
            <span className="tb-logi-o-sh">{itemsLine(o, 1)}</span>
          </span>
          {o.hqNote ? <span className="h">본사 · {o.hqNote}</span> : o.memo ? <span className="h">메모 · {o.memo}</span> : null}
        </button>
        <span className="tb-logi-o-v">{won(o.total)}</span>
        <span className="tb-logi-o-a">
          {next ? (
            <button type="button" className="tb-btn" disabled={busy} onClick={() => setStatus(next)}>
              {ST_LABEL[next]}
            </button>
          ) : null}
        </span>
        <button type="button" className="tb-logi-o-x" aria-expanded={open} aria-label={open ? `${name} 발주 접기` : `${name} 발주 펼치기`} onClick={() => setOpen((v) => !v)}>
          <Icon name="chevD" size={16} />
        </button>
      </div>

      {open ? (
        <div className="tb-logi-o-d">
          {o.items.length ? (
            <ul className="tb-logi-o-its" aria-label="품목">
              {o.items.map((i, k) => (
                <li key={`${i.name}${k}`}>
                  <span className="n">{i.name}</span>
                  <span className="q">
                    {fmt(i.qty)}
                    <em>{i.unit ?? '개'}</em>
                  </span>
                  <span className="v">{won(i.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tb-logi-o-none">{itemsLine(o)}</p>
          )}
          <dl className="tb-logi-o-kv">
            <div>
              <dt>배송</dt>
              <dd>{o.deliveryDate ? dayL(o.deliveryDate) : '–'}</dd>
            </div>
            <div>
              <dt>넣은 사람</dt>
              <dd>{o.by}</dd>
            </div>
            {!app ? (
              <div>
                <dt>출고</dt>
                <dd>
                  {o.outQty ?? '–'} / {fmt(o.qty)}개 · 부가세 포함
                </dd>
              </div>
            ) : null}
            {o.memo ? (
              <div>
                <dt>점주 메모</dt>
                <dd>{o.memo}</dd>
              </div>
            ) : null}
            {o.hqNote ? (
              <div>
                <dt>본사 메모</dt>
                <dd>{o.hqNote}</dd>
              </div>
            ) : null}
          </dl>
          {!app ? <p className="tb-logi-o-j">제때로 들어온 발주예요. 확정 · 출고는 제때에서 하고, 여기서는 읽기만 해요.</p> : null}
          {app && canWrite ? (
            <div className="tb-logi-o-acts">
              {o.status !== 'CANCELED' ? (
                <>
                  <span className="l">단계</span>
                  <div className="tb-chips" role="group" aria-label={`${name} 발주 단계`}>
                    {STEPS.map((s) => (
                      <button key={s} type="button" className="tb-chip" aria-pressed={o.status === s} disabled={busy} onClick={() => o.status !== s && setStatus(s)}>
                        {ST_LABEL[s]}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              <span className="tb-grow" />
              {cancelable ? (
                <button type="button" className="tb-btn" disabled={busy} onClick={() => setAsk('cancel')}>
                  대리 취소
                </button>
              ) : null}
              {o.status !== 'CANCELED' && o.status !== 'REJECTED' ? (
                <button type="button" className="tb-btn tb-logi-btn-dan" disabled={busy} onClick={() => (setNote(''), setAsk('reject'))}>
                  반려
                </button>
              ) : null}
              {dead ? (
                <button type="button" className="tb-btn" disabled={busy} onClick={() => setAsk('delete')}>
                  기록 삭제
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {ask === 'reject' ? (
        <LogiDialog
          title="반려할까요?"
          note={`${name} · ${o.no ?? ''} · ${won(o.total)}`}
          onClose={() => setAsk(null)}
          footer={
            <>
              <button type="button" className="tb-btn" onClick={() => setAsk(null)}>
                닫기
              </button>
              <button type="button" className="tb-btn tb-btn-pri tb-logi-btn-pdan" disabled={busy} onClick={() => setStatus('REJECTED', note.trim() || undefined)}>
                반려
              </button>
            </>
          }
        >
          <label className="tb-logi-f">
            <span>반려 사유 · 점주에게 보여요</span>
            <textarea className="tb-in tb-logi-ta" value={note} rows={3} placeholder="예: 소스 재고가 모자라요. 내일 오전에 다시 넣어 주세요" onChange={(e) => setNote(e.target.value)} />
          </label>
        </LogiDialog>
      ) : null}
      {ask === 'cancel' ? (
        <LogiDialog
          title="점주 대신 취소할까요?"
          note={`${name} · ${o.no ?? ''} · ${won(o.total)}`}
          onClose={() => setAsk(null)}
          footer={
            <>
              <button type="button" className="tb-btn" onClick={() => setAsk(null)}>
                닫기
              </button>
              <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void run(() => api(`orders/${o.id}/cancel`, { method: 'POST' }), '취소했어요')}>
                대리 취소
              </button>
            </>
          }
        >
          <p className="tb-logi-dlg-t">
            {`${hourL(cutoff?.cutoffHour ?? 15)} 마감 전이라 취소할 수 있어요. 점주 포털에는 ‘본사에서 대신 취소했어요’로 보여요.`}
          </p>
        </LogiDialog>
      ) : null}
      {ask === 'delete' ? (
        <LogiDialog
          title="이 기록을 지울까요?"
          note={`${name} · ${o.no ?? ''} · ${ST_LABEL[o.status]}`}
          onClose={() => setAsk(null)}
          footer={
            <>
              <button type="button" className="tb-btn" onClick={() => setAsk(null)}>
                닫기
              </button>
              <button type="button" className="tb-btn tb-btn-pri tb-logi-btn-pdan" disabled={busy} onClick={() => void run(() => api(`orders/${o.id}`, { method: 'DELETE' }), '지웠어요')}>
                기록 삭제
              </button>
            </>
          }
        >
          <p className="tb-logi-dlg-t">취소 · 반려된 발주 기록을 목록에서 지워요. 지운 기록은 되돌릴 수 없어요.</p>
        </LogiDialog>
      ) : null}
    </li>
  );
}
