'use client';

import { useCallback, useEffect, useState } from 'react';
import { ChipBar, Sk, SkChips, SkList, SkWrap, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dLabel, won } from '@/lib/format';

interface Cutoff {
  today: string;
  open: boolean;
  cutoffHour: number;
  closeAt: string;
  deliveryDate: string;
}
interface Product {
  id: string;
  name: string;
  unit: string;
  group: string | null;
  price: number;
  note: string | null;
  my: number;
  n: number;
}
type Status = 'SUBMITTED' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'REJECTED' | 'CANCELED';
interface Order {
  id: string;
  no: string;
  orderDate: string;
  deliveryDate: string | null;
  status: Status;
  total: number;
  hqNote: string | null;
  createdAt: string;
  items: { name: string; qty: number }[];
}
interface Home {
  store: { id: string; name: string };
  cutoff: Cutoff;
  notice: string;
  products: Product[];
  orders: Order[];
}

const ST: Record<Status, [string, string]> = {
  SUBMITTED: ['접수', 'yel'],
  CONFIRMED: ['확정', 'blu'],
  SHIPPED: ['출고', 'blu'],
  DELIVERED: ['배송완료', 'grn'],
  REJECTED: ['반려', 'red'],
  CANCELED: ['취소', ''],
};
const FAV = '★ 우리 매장 자주 시키는 품목';

/** 발주 탭: 기존 점주앱 renderOrder. 말로 발주는 2차 */
export default function OrderTab() {
  const [S, setS] = useState<Home | null>(null);
  const [err, setErr] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [memo, setMemo] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState(false);
  const [, tick] = useState(0);

  const load = useCallback(async () => {
    try {
      setS(await api<Home>('owner/orders'));
      setErr('');
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, [load]);

  if (err)
    return (
      <div className="card">
        불러오기 실패: {err}{' '}
        <button className="btn" onClick={() => void load()}>
          다시
        </button>
      </div>
    );
  // 받기 전: 마감 안내 줄 → 품목 묶음 칩 → 품목 목록 모양
  if (!S)
    return (
      <SkWrap className="sk-page">
        <Sk h={58} r={14} />
        <SkChips n={5} />
        <SkList rows={7} title={false} />
      </SkWrap>
    );

  const msLeft = new Date(S.cutoff.closeAt).getTime() - Date.now();
  const open = S.cutoff.open && msLeft > 0;
  const remain = `${Math.floor(msLeft / 3_600_000) ? `${Math.floor(msLeft / 3_600_000)}시간 ` : ''}${Math.floor((msLeft % 3_600_000) / 60_000)}분`;
  const P = S.products
    .map((p) => ({ ...p, cat: p.my >= 2 ? FAV : p.group || '기타' }))
    .sort((a, b) => Number(b.my >= 2) - Number(a.my >= 2) || b.my - a.my || b.n - a.n);
  const cats = [...new Set(P.map((p) => p.cat))];
  // 고른 카테고리만 (없거나 사라졌으면 전체)
  const shown = cat && cats.includes(cat) ? [cat] : cats;
  const total = P.reduce((a, p) => a + (cart[p.id] ?? 0) * p.price, 0);
  const q = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, Math.min(999, (c[id] ?? 0) + d)) }));

  const submit = async () => {
    const items = Object.entries(cart)
      .filter(([, v]) => v > 0)
      .map(([productId, qty]) => ({ productId, qty }));
    if (!items.length || !confirm('이대로 발주할까요?')) return;
    setBusy(true);
    try {
      const r = await api<{ no: string }>('owner/orders', { body: { items, memo } });
      toast(`${r.no} 발주 접수됐어요`);
      setCart({});
      setMemo('');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
      void load();
    }
  };
  const cancel = async (o: Order) => {
    if (!confirm(`${o.no} 발주를 취소할까요?`)) return;
    try {
      await api(`owner/orders/${o.id}/cancel`, { method: 'POST' });
      toast('취소했습니다');
    } catch (e) {
      toast((e as Error).message);
    }
    void load();
  };

  return (
    <div className="owner-pg">
      <div className={`banner ${open ? 'ok' : 'no'}`}>
        <div className="big">{open ? '발주 가능' : '오늘 발주 마감'}</div>
        <div className="sm grow">
          {open ? (
            <>
              오후 {S.cutoff.cutoffHour - 12}시까지 <b>{remain}</b> 남음 · 배송 {dLabel(S.cutoff.deliveryDate)}
            </>
          ) : (
            `오후 ${S.cutoff.cutoffHour - 12}시가 지나 발주 · 취소가 막혔어요. 내일 0시부터 다시 열립니다.`
          )}
        </div>
      </div>
      {S.notice && (
        <div className="note brk" style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>
          {S.notice}
        </div>
      )}
      <div className="note" style={{ marginTop: 10 }}>
        품목과 가격은 제때 기준(부가세 포함)이에요 · {S.products.length}개 품목. 앱으로 넣은 발주는 본사 확인 후 제때로 들어가요. 급한 발주는 지금처럼 제때 앱으로 해 주세요.
      </div>

      <h3 style={{ margin: '20px 0 8px' }}>발주하기</h3>
      {/* 카테고리: 한 줄 가로 스크롤, 위에 붙어 있음 */}
      {cats.length > 1 && (
        <div className="op-cats">
          <ChipBar
            label="카테고리"
            items={[['', `전체 ${P.length}`] as const, ...cats.map((c) => [c, `${c} ${P.filter((p) => p.cat === c).length}`] as const)]}
            value={cat && cats.includes(cat) ? cat : ''}
            onChange={setCat}
          />
        </div>
      )}
      {shown.map((c) => (
        <div key={c}>
          <div className="op-cat-h">{c}</div>
          {P.filter((p) => p.cat === c).map((p) => (
            <div key={p.id} className="row card op-item" style={{ padding: '10px 12px', marginBottom: 6 }}>
              <div className="grow brk">
                <div className="b">{p.name}</div>
                <div className="xs mut">
                  {p.unit} · {won(p.price)}
                  {p.note ? ` · ${p.note}` : ''}
                </div>
              </div>
              <button className="btn sm op-qb" aria-label={`${p.name} 빼기`} onClick={() => q(p.id, -1)} disabled={!open}>
                −
              </button>
              <b style={{ width: 30, textAlign: 'center' }}>{cart[p.id] ?? 0}</b>
              <button className="btn sm op-qb" aria-label={`${p.name} 더하기`} onClick={() => q(p.id, 1)} disabled={!open}>
                ＋
              </button>
            </div>
          ))}
        </div>
      ))}
      <div className="cmd" style={{ maxWidth: 'none', marginTop: 8 }}>
        <input
          placeholder="본사에 남길 메모 (선택)"
          style={{ flex: 1 }}
          value={memo}
          maxLength={500}
          disabled={!open}
          onChange={(e) => setMemo(e.target.value)}
        />
      </div>
      <div className="row op-bar" style={{ position: 'sticky', bottom: 0, background: 'var(--bg)', padding: '12px 0', marginTop: 8 }}>
        <div>
          <div className="xs mut">합계</div>
          <div className="big">{won(total)}</div>
        </div>
        <span className="grow" />
        <button className="btn acc" style={{ padding: '12px 22px' }} onClick={submit} disabled={!open || !total || busy}>
          발주하기
        </button>
      </div>

      <h3 style={{ margin: '20px 0 8px' }}>내 발주 내역</h3>
      {S.orders.length ? (
        S.orders.map((o) => (
          <div key={o.id} className="task">
            <div className="row wrap">
              <span className={`tag ${ST[o.status][1]}`}>
                <span className="d" />
                {ST[o.status][0]}
              </span>
              <b>{o.no}</b>
              <span className="mut sm">
                {dLabel(o.orderDate)} {new Date(o.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} · 배송{' '}
                {o.deliveryDate ? dLabel(o.deliveryDate) : '–'}
              </span>
              <span className="grow" />
              <b>{won(o.total)}</b>
            </div>
            <div className="sm brk" style={{ marginTop: 6 }}>
              {o.items.map((i) => `${i.name} ${i.qty}`).join(' · ')}
            </div>
            {o.hqNote && <div className="xs blu brk">본사: {o.hqNote}</div>}
            {o.orderDate === S.cutoff.today && open && ['SUBMITTED', 'CONFIRMED'].includes(o.status) && (
              <button className="btn sm ghost" style={{ marginTop: 8 }} onClick={() => void cancel(o)}>
                취소
              </button>
            )}
          </div>
        ))
      ) : (
        <div className="card mut">최근 2주 동안 앱으로 넣은 발주가 없어요. 제때 발주 기록은 현황 탭에서 볼 수 있어요.</div>
      )}
    </div>
  );
}
