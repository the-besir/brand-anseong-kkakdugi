'use client';

import { useMemo, useState } from 'react';
import { TbSelect, TbStepper, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { downloadCsv } from '@/lib/download';
import { LogiDialog } from './dialog-n';
import {
  addYm,
  brandStores,
  dayL,
  fmt,
  gross,
  hourL,
  isIn,
  kstNowYm,
  md,
  monthRange,
  remainOf,
  remainText,
  sum,
  won,
  type Cutoff,
  type Order,
  type Product,
  type Store,
} from './data';

/* =====================================================================
 * 본사 대리 발주 (옛 ProxyForm 과 같은 API: POST orders { storeId, items, memo })
 *  - 매장: 찾기 되는 선택 상자. 오늘 이미 발주가 있는 매장은 옆에 적는다
 *  - 품목: 필수 품목 먼저. 수량은 − / + 와 숫자 칸 (0~999, 옛 화면과 같은 범위)
 *  - '지난 발주와 같게': 그 매장의 가장 최근 발주 수량을 그대로 채운다 (품목 이름으로 맞춘다)
 *  - 아래 줄: 고른 품목 수 · 합계(부가세 포함) · 발주 넣기
 * ===================================================================== */
export function ProxyDialog({
  stores,
  products,
  orders,
  cutoff,
  storeId: first,
  onClose,
  onDone,
}: {
  stores: Store[];
  products: Product[];
  orders: Order[] | null;
  cutoff: Cutoff | null;
  storeId?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const list = brandStores(stores);
  const [storeId, setStoreId] = useState(first ?? list[0]?.id ?? '');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const ps = useMemo(() => [...products.filter((p) => p.active)].sort((a, b) => (a.category === b.category ? 0 : a.category === 'REQUIRED' ? -1 : 1)), [products]);
  const total = sum(ps.map((p) => (qty[p.id] ?? 0) * gross(p)));
  const picked = ps.filter((p) => (qty[p.id] ?? 0) > 0).length;
  const today = cutoff?.today;
  const todayOf = (id: string) => (orders ?? []).filter((o) => o.storeId === id && o.orderDate === today && isIn(o));
  const last = (orders ?? []).filter((o) => o.storeId === storeId && isIn(o) && o.items.length).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0];
  const r = remainOf(cutoff?.closeAt);
  const closed = !cutoff?.open || !r;
  const opts: TbOption[] = list.map((s) => ({
    value: s.id,
    label: storeShort(s.name),
    hint: s.status === 'PREPARING' ? '오픈 준비' : todayOf(s.id).length ? '오늘 발주 있음' : undefined,
  }));

  const set = (id: string, v: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(999, Math.round(v) || 0)) }));
  const fillLast = () => {
    if (!last) return;
    const next: Record<string, number> = {};
    let miss = 0;
    for (const it of last.items) {
      const p = ps.find((x) => x.name === it.name);
      if (p) next[p.id] = Math.min(999, (next[p.id] ?? 0) + it.qty);
      else miss++;
    }
    setQty(next);
    toast(miss ? `${md(last.orderDate)} 발주로 채웠어요 · 지금 팔지 않는 품목 ${miss}개는 뺐어요` : `${md(last.orderDate)} 발주와 같게 채웠어요`);
  };
  const submit = async () => {
    const items = Object.entries(qty)
      .filter(([, q]) => q > 0)
      .map(([productId, q]) => ({ productId, qty: q }));
    if (!storeId) return toast('매장을 골라 주세요');
    if (!items.length) return toast('수량을 넣어 주세요');
    setBusy(true);
    try {
      const res = await api<{ no: string }>('orders', { body: { storeId, items, memo } });
      toast(`${res.no} 발주를 넣었어요`);
      onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const dup = todayOf(storeId);
  return (
    <LogiDialog
      wide
      persist={picked > 0 || !!memo}
      title="본사 대리 발주"
      note={
        closed
          ? `${hourL(cutoff?.cutoffHour ?? 15)}가 지나 오늘 발주는 닫혔어요`
          : `오늘 ${today ? dayL(today) : ''} 발주 · 배송 ${cutoff?.deliveryDate ? dayL(cutoff.deliveryDate) : '다음 날'} · 마감까지 ${remainText(r)}`
      }
      onClose={onClose}
      top={
        <div className="tb-logi-px-top">
          <TbSelect label="매장" value={storeId} options={opts} onChange={(v) => setStoreId(v)} searchable />
          <button type="button" className="tb-btn" disabled={!last} onClick={fillLast} title={last ? `${dayL(last.orderDate)} ${last.no ?? ''}` : '최근 60일 발주가 없어요'}>
            지난 발주와 같게{last ? ` (${md(last.orderDate)})` : ''}
          </button>
          {dup.length ? (
            <p className="tb-logi-px-dup">
              오늘 이미 {dup.length}건 · {won(sum(dup.map((o) => o.total)))} 넣었어요. 더 넣으면 따로 한 건이 돼요
            </p>
          ) : null}
        </div>
      }
      footer={
        <>
          <p className="tb-logi-px-sum">
            {picked ? (
              <>
                품목 {picked}개 · <b>{won(total)}</b>
                <span>부가세 포함</span>
              </>
            ) : (
              <span>수량을 넣으면 합계가 보여요</span>
            )}
          </p>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={() => void submit()} disabled={busy || closed}>
            발주 넣기
          </button>
        </>
      }
    >
      <div className="tb-logi-px" role="table" aria-label="품목과 수량">
        <div className="tb-logi-px-h" role="row">
          <span role="columnheader">품목</span>
          <span role="columnheader" className="r">
            단가(부가세 포함)
          </span>
          <span role="columnheader" className="c">
            수량
          </span>
          <span role="columnheader" className="r">
            금액
          </span>
        </div>
        {ps.map((p) => {
          const q = qty[p.id] ?? 0;
          return (
            <div key={p.id} className={`tb-logi-px-r ${q ? 'is-on' : ''}`} role="row">
              <span role="cell" className="n">
                {p.name}
                <em>{p.unit}</em>
                {p.category === 'REQUIRED' ? <i className="tb-logi-req">필수</i> : null}
              </span>
              <span role="cell" className="v">
                {won(gross(p))}
              </span>
              <span role="cell" className="tb-logi-qty">
                <button type="button" aria-label={`${p.name} 하나 빼기`} disabled={!q} onClick={() => set(p.id, q - 1)}>
                  −
                </button>
                <input
                  className="tb-in"
                  inputMode="numeric"
                  aria-label={`${p.name} 수량`}
                  value={q || ''}
                  placeholder="0"
                  onChange={(e) => set(p.id, Number(e.target.value.replace(/\D/g, '')))}
                />
                <button type="button" aria-label={`${p.name} 하나 더`} disabled={q >= 999} onClick={() => set(p.id, q + 1)}>
                  +
                </button>
              </span>
              <span role="cell" className={`v ${q ? '' : 'is-off'}`}>
                {q ? won(q * gross(p)) : '–'}
              </span>
            </div>
          );
        })}
      </div>
      <label className="tb-logi-f">
        <span>메모 (선택)</span>
        <input className="tb-in" value={memo} placeholder="예: 점주 전화 요청 · 내일 오전 도착" onChange={(e) => setMemo(e.target.value)} />
      </label>
    </LogiDialog>
  );
}

/* =====================================================================
 * 엑셀 다운로드 (옛 exportMonth 와 같은 API · 같은 열). 옛 화면의 '달 적기' 창 대신 달을 넘겨 고른다
 * ===================================================================== */
export function ExportDialog({ ym: first, stores, onClose }: { ym: string; stores: Store[]; onClose: () => void }) {
  const [ym, setYm] = useState(first);
  const [busy, setBusy] = useState(false);
  const now = kstNowYm();
  const [y, m] = ym.split('-').map(Number);
  const run = () => {
    setBusy(true);
    api<{ orders: Order[] }>(monthRange(ym))
      .then(({ orders }) => {
        if (!orders.length) return toast('그 달 발주가 없어요');
        const nm = (o: Order) => o.storeName ?? stores.find((x) => x.id === o.storeId)?.name ?? '';
        downloadCsv(
          `발주_${ym}`,
          ['주문번호', '주문일', '배송일', '매장', '출처', '상태', '품목', '수량', '단위', '금액', '주문 합계', '메모'],
          orders.flatMap((o) =>
            (o.items.length ? o.items : [{ name: '', qty: o.qty, unit: null, amount: o.total }]).map((it) => [
              o.no ?? '',
              o.orderDate.slice(0, 10),
              o.deliveryDate?.slice(0, 10) ?? '',
              nm(o),
              o.source === 'JETTE' ? '제때' : '앱',
              o.status,
              it.name,
              it.qty,
              it.unit ?? '',
              it.amount,
              o.total,
              o.memo ?? '',
            ]),
          ),
        );
        toast(`${m}월 발주 ${fmt(orders.length)}건을 받았어요`);
        onClose();
      })
      .catch((e: Error) => toast(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <LogiDialog
      title="엑셀 다운로드"
      note="한 달 발주를 품목마다 한 줄씩 엑셀(CSV)로 받아요"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={run}>
            받기
          </button>
        </>
      }
    >
      <div className="tb-logi-xls">
        <span>받을 달</span>
        <TbStepper prev="이전 달" next="다음 달" onPrev={() => setYm(addYm(ym, -1))} onNext={() => setYm(addYm(ym, 1))} nextOff={ym >= now}>
          {y}년 {m}월
        </TbStepper>
      </div>
      <p className="tb-logi-dlg-t">열: 주문번호 · 주문일 · 배송일 · 매장 · 출처(앱 · 제때) · 상태 · 품목 · 수량 · 단위 · 금액 · 주문 합계 · 메모. 취소 · 반려도 상태와 함께 들어가요.</p>
    </LogiDialog>
  );
}
