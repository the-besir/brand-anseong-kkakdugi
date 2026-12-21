'use client';

import { useCallback, useEffect, useState } from 'react';
import { Sk, SkChips, SkList, SkWrap, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { LoadFail, PageH, Sec, St, type Tone } from '@/components/on';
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

const ST: Record<Status, [string, Tone]> = {
  SUBMITTED: ['접수', 'warning'],
  CONFIRMED: ['확정', 'info'],
  SHIPPED: ['출고', 'info'],
  DELIVERED: ['배송 완료', 'success'],
  REJECTED: ['반려', 'danger'],
  CANCELED: ['취소', 'neutral'],
};
const FAV = '우리 매장 자주 시키는 품목';
const Minus = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M5 12h14" />
  </svg>
);
const Plus = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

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

  if (err) return <LoadFail msg={err} retry={() => void load()} />;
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

  const hh = S.cutoff.cutoffHour > 12 ? `오후 ${S.cutoff.cutoffHour - 12}시` : `오전 ${S.cutoff.cutoffHour}시`;
  const picked = Object.values(cart).filter((v) => v > 0).length;

  return (
    <div className="on-pg">
      <PageH title="발주" sub={`제때 기준 ${S.products.length}개 품목 · 부가세 포함`} />

      {/* 맨 위 핵심: 지금 발주할 수 있나, 언제까지 */}
      <div className="on-hero on-open">
        <div className="on-open-h">
          {open ? <St tone="success">발주 가능</St> : <St tone="neutral">오늘 발주 마감</St>}
          <span className="on-hero-l">배송 {dLabel(S.cutoff.deliveryDate)}</span>
        </div>
        {open ? (
          <>
            <div className="on-hero-v">
              {remain}
              <small> 남음</small>
            </div>
            <p className="on-hero-s">
              오늘 <b>{hh}</b>에 발주 · 취소가 마감돼요
            </p>
          </>
        ) : (
          <>
            <div className="on-hero-v">내일 0시에 열려요</div>
            <p className="on-hero-s">{hh}가 지나 오늘 발주 · 취소가 막혔어요</p>
          </>
        )}
      </div>

      {S.notice && (
        <div className="on-note on-pre" style={{ marginTop: 12 }}>
          <div className="on-note-h">본사 안내</div>
          {S.notice}
        </div>
      )}

      <Sec title="발주하기" note="앱으로 넣은 발주는 본사 확인 후 제때로 들어가요. 급한 발주는 제때 앱으로 해 주세요.">
        {/* 카테고리: 한 줄 가로로 밀고, 위 줄 아래에 붙는다 */}
        {cats.length > 1 && (
          <div className="on-cats" role="group" aria-label="카테고리">
            {[['', '전체', P.length] as const, ...cats.map((c) => [c, c, P.filter((p) => p.cat === c).length] as const)].map(([k, l, n]) => (
              <button
                key={k || 'all'}
                type="button"
                className="tb-chip"
                aria-pressed={(cat && cats.includes(cat) ? cat : '') === k}
                onClick={() => setCat(k)}
              >
                {l}
                <span>{n}</span>
              </button>
            ))}
          </div>
        )}
        {shown.map((c) => (
          <div key={c}>
            <h3 className="on-cat-h">{c}</h3>
            <div className="on-list">
              {P.filter((p) => p.cat === c).map((p) => {
                const n = cart[p.id] ?? 0;
                return (
                  <div key={p.id} className={`on-li on-item ${n ? 'is-on' : 'is-off'}`}>
                    <div className="on-li-x">
                      <div className="on-li-n">{p.name}</div>
                      <div className="on-li-s">
                        {p.unit} · {won(p.price)}
                        {p.note ? ` · ${p.note}` : ''}
                      </div>
                    </div>
                    <div className="on-qty">
                      <button type="button" aria-label={`${p.name} 빼기`} onClick={() => q(p.id, -1)} disabled={!open || !n}>
                        <Minus />
                      </button>
                      <output aria-live="polite">{n}</output>
                      <button type="button" aria-label={`${p.name} 더하기`} onClick={() => q(p.id, 1)} disabled={!open}>
                        <Plus />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="on-fld" style={{ marginTop: 16 }}>
          <label htmlFor="om">본사에 남길 메모 (선택)</label>
          <input id="om" className="tb-field" placeholder="예: 포장 박스 같이 보내 주세요" value={memo} maxLength={500} disabled={!open} onChange={(e) => setMemo(e.target.value)} />
        </div>
        <div className="on-bar">
          <div className="on-bar-x">
            <div className="on-bar-l">{picked ? `${picked}개 품목 합계` : '합계'}</div>
            <div className="on-bar-v">{won(total)}</div>
          </div>
          <button type="button" className="tb-btn tb-btn-pri is-l" onClick={submit} disabled={!open || !total || busy}>
            {busy ? '보내는 중…' : '발주하기'}
          </button>
        </div>
      </Sec>

      <Sec title="내 발주 내역" note="최근 2주 동안 앱으로 넣은 발주예요. 제때 발주 기록은 현황 탭에서 봐요." className="on-order">
        {S.orders.length ? (
          <div className="on-cards">
            {S.orders.map((o) => (
              <article key={o.id} className="on-card">
                <div className="on-card-h">
                  <St tone={ST[o.status][1]}>{ST[o.status][0]}</St>
                  <span className="on-card-v">{won(o.total)}</span>
                </div>
                <div className="on-li-s on-card-m">
                  <span>{o.no}</span>
                  <span>
                    {dLabel(o.orderDate)} {new Date(o.createdAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })} 주문
                  </span>
                  <span>배송 {o.deliveryDate ? dLabel(o.deliveryDate) : '미정'}</span>
                </div>
                <div className="on-order-its">{o.items.map((i) => `${i.name}\u00a0×\u00a0${i.qty}`).join(' · ')}</div>
                {o.hqNote && <div className="on-order-hq">본사: {o.hqNote}</div>}
                {o.orderDate === S.cutoff.today && open && ['SUBMITTED', 'CONFIRMED'].includes(o.status) && (
                  <button type="button" className="tb-btn tb-btn-white is-s" onClick={() => void cancel(o)}>
                    발주 취소
                  </button>
                )}
              </article>
            ))}
          </div>
        ) : (
          <p className="on-empty">최근 2주 동안 앱으로 넣은 발주가 없어요</p>
        )}
      </Sec>
    </div>
  );
}
