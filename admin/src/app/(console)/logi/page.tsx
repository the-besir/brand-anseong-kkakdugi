'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Empty, Kpi, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { dayLabel, man, won } from '@/lib/format';

type Status = 'SUBMITTED' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'REJECTED' | 'CANCELED' | 'DRAFT';
interface Order {
  id: string;
  no: string | null;
  source: 'JETTE' | 'DIRECT';
  type: 'NORMAL' | 'RETURN';
  storeId: string;
  storeName?: string;
  orderDate: string;
  deliveryDate: string | null;
  status: Status;
  total: number;
  qty: number;
  outQty: number | null;
  memo: string | null;
  hqNote: string | null;
  by: string;
  createdAt: string;
  items: { name: string; qty: number; unit: string | null; amount: number }[];
}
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
  category: 'REQUIRED' | 'SUPPLY';
  group: string | null;
  price: number;
  vatIncluded: boolean;
  taxable: boolean;
  cost: number | null;
  costEstimated: boolean;
  supplier: string | null;
  active: boolean;
  note: string | null;
  jetteName: string | null;
}
interface Store {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: string;
  ownerPhone: string | null;
}

const ST_LABEL: Record<Status, string> = {
  DRAFT: '저장',
  SUBMITTED: '접수',
  CONFIRMED: '확정',
  SHIPPED: '출고',
  DELIVERED: '배송완료',
  REJECTED: '반려',
  CANCELED: '취소',
};
const ST_CLASS: Record<Status, string> = {
  DRAFT: '',
  SUBMITTED: 'yel',
  CONFIRMED: 'blu',
  SHIPPED: 'blu',
  DELIVERED: 'grn',
  REJECTED: 'red',
  CANCELED: '',
};
const DEAD: Status[] = ['CANCELED', 'REJECTED'];
const TABS = [
  ['month', '월 발주 현황'],
  ['today', '오늘 발주'],
  ['hist', '발주 내역'],
  ['prod', '품목 관리'],
  ['portal', '점주 안내'],
] as const;
type Tab = (typeof TABS)[number][0];

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const kstNowYm = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()).slice(0, 7);
const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).getUTCDate();
const gross = (p: Pick<Product, 'price' | 'vatIncluded' | 'taxable'>) =>
  p.taxable && !p.vatIncluded ? Math.round(p.price * 1.1) : p.price;
const brandStores = (ss: Store[]) => ss.filter((s) => s.type !== 'PARTNER' && s.status !== 'CLOSED');

function useRemain(closeAt?: string) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!closeAt) return '';
  const ms = new Date(closeAt).getTime() - Date.now();
  if (ms <= 0) return '';
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h ? `${h}시간 ` : ''}${m}분`;
}

/** 물류 · 발주: 기존 본사앱 viewLogi (월 현황 · 오늘 · 내역 · 품목 · 점주 안내) */
export default function LogiPage() {
  const { me } = useMe();
  const canWrite = me?.access.logi === 'WRITE';
  const [tab, setTab] = useState<Tab>('month');
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [cutoff, setCutoff] = useState<Cutoff | null>(null);
  const [stores, setStores] = useState<Store[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [proxy, setProxy] = useState(false);

  const load = useCallback(async (show = false) => {
    try {
      const r = await api<{ cutoff: Cutoff; orders: Order[] }>('orders');
      setOrders(r.orders);
      setCutoff(r.cutoff);
      if (show) toast('불러왔습니다');
    } catch (e) {
      toast((e as Error).message);
    }
  }, []);
  const loadProducts = useCallback(() => {
    api<Product[]>('products')
      .then(setProducts)
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    void load();
    loadProducts();
    api<Store[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message));
  }, [load, loadProducts]);

  const remain = useRemain(cutoff?.closeAt);
  const open = cutoff?.open ?? false;

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className={`banner ${open ? 'ok' : 'no'}`}>
        <div className="big">{open ? '발주 가능' : '오늘 발주 마감'}</div>
        <div className="grow sm">
          {open ? (
            <>
              오후 {(cutoff?.cutoffHour ?? 15) - 12}시 마감까지 <b>{remain}</b> 남았습니다. 취소도 마감 전까지 점주가 직접 할 수 있어요.
            </>
          ) : (
            '마감 시각이 지나 발주 · 취소가 막혔습니다. 내일 0시부터 다시 열립니다.'
          )}
          <div className="xs mut">마감은 서버(한국 시간) 기준 · 배송일은 발주 다음 날(일요일은 월요일)</div>
        </div>
        <button className="btn sm" onClick={() => void load(true)}>
          새로고침
        </button>
      </div>

      <div className="tabs">
        {TABS.map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'month' && <MonthTab stores={stores} />}
      {tab === 'today' && (
        <TodayTab
          orders={orders}
          cutoff={cutoff}
          stores={stores}
          canWrite={canWrite}
          onChanged={load}
          onProxy={() => (open ? setProxy(true) : toast('마감 시각이 지나 발주할 수 없어요'))}
        />
      )}
      {tab === 'hist' && <HistTab orders={orders} stores={stores} cutoff={cutoff} canWrite={canWrite} onChanged={load} />}
      {tab === 'prod' && <ProductTab products={products} canWrite={canWrite} onChanged={loadProducts} />}
      {tab === 'portal' && <PortalTab canWrite={canWrite} />}

      {proxy && (
        <ProxyForm
          stores={brandStores(stores)}
          products={products.filter((p) => p.active)}
          onClose={() => setProxy(false)}
          onDone={() => {
            setProxy(false);
            void load();
          }}
        />
      )}
    </div>
  );
}

// ───────── 발주 한 건

function OrderRow({
  o,
  actions,
  cutoff,
  onChanged,
}: {
  o: Order;
  actions: boolean;
  cutoff: Cutoff | null;
  onChanged: () => void;
}) {
  const run = async (fn: () => Promise<unknown>, msg: string) => {
    try {
      await fn();
      toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const setStatus = (status: Status) => {
    let note: string | undefined;
    if (status === 'REJECTED') {
      const r = prompt('반려 사유 (점주에게 보입니다)');
      if (r == null) return;
      note = r;
    }
    void run(() => api(`orders/${o.id}/status`, { method: 'PATCH', body: { status, note } }), `${ST_LABEL[status]} 처리했습니다`);
  };
  const app = o.source === 'DIRECT';
  const cancelable = app && cutoff?.open && o.orderDate === cutoff.today && ['SUBMITTED', 'CONFIRMED'].includes(o.status);

  return (
    <div className="task">
      <div className="row wrap">
        <span className={`tag ${ST_CLASS[o.status]}`}>
          <span className="d" />
          {ST_LABEL[o.status]}
        </span>
        <b>{o.storeName}</b>
        <span className="mut sm">
          {o.no} · {app ? new Date(o.createdAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : `주문 ${dayLabel(o.orderDate)}`} · {o.by}
          {o.type === 'RETURN' ? ' · 반품' : ''}
        </span>
        <span className="grow" />
        {actions && app && DEAD.includes(o.status) && (
          <button
            className="btn sm ghost"
            onClick={() => confirm('취소 · 반려된 발주 기록을 지울까요?') && void run(() => api(`orders/${o.id}`, { method: 'DELETE' }), '지웠습니다')}
          >
            기록 삭제
          </button>
        )}
        <b>{won(o.total)}</b>
      </div>
      <div className="sm" style={{ marginTop: 6, color: 'var(--mut)' }}>
        {o.items.length ? o.items.map((i) => `${i.name} ${i.qty}개${i.unit ? ` (${i.unit})` : ''}`).join(' · ') : '품목 기록 없음 (2026-05-11 이전 제때 발주)'}
      </div>
      {o.memo && <div className="xs mut">메모: {o.memo}</div>}
      {o.hqNote && <div className="xs blu">본사: {o.hqNote}</div>}
      {!app && (
        <div className="xs mut" style={{ marginTop: 6 }}>
          제때 주문 · 배송 {o.deliveryDate ? dayLabel(o.deliveryDate) : '–'} · 출고 {o.outQty ?? '-'}/{o.qty}개 · 부가세 포함
        </div>
      )}
      {actions && app && o.status !== 'CANCELED' && (
        <div className="row wrap" style={{ marginTop: 8 }}>
          {(['CONFIRMED', 'SHIPPED', 'DELIVERED'] as const).map((s) => (
            <button key={s} className={`btn sm ${o.status === s ? 'pri' : ''}`} onClick={() => setStatus(s)}>
              {ST_LABEL[s]}
            </button>
          ))}
          <button className="btn sm dan" onClick={() => setStatus('REJECTED')}>
            반려
          </button>
          {cancelable && (
            <button
              className="btn sm ghost"
              onClick={() => confirm('이 발주를 점주 대신 취소할까요?') && void run(() => api(`orders/${o.id}/cancel`, { method: 'POST' }), '취소했습니다')}
            >
              취소(대리)
            </button>
          )}
          <span className="grow" />
          <span className="xs mut">배송 {o.deliveryDate ? dayLabel(o.deliveryDate) : '–'}</span>
        </div>
      )}
    </div>
  );
}

// ───────── 월 발주 현황

function MonthTab({ stores }: { stores: Store[] }) {
  const [ym, setYm] = useState(kstNowYm());
  const [stf, setStf] = useState('');
  const [all, setAll] = useState<Order[] | null>(null);
  const [prev, setPrev] = useState<Order[]>([]);

  useEffect(() => {
    setAll(null);
    const range = (m: string) => `orders?from=${m}-01&to=${m}-${String(lastDay(m)).padStart(2, '0')}`;
    Promise.all([api<{ orders: Order[] }>(range(ym)), api<{ orders: Order[] }>(range(addYm(ym, -1)))])
      .then(([a, b]) => {
        setAll(a.orders.filter((o) => !DEAD.includes(o.status)));
        setPrev(b.orders.filter((o) => !DEAD.includes(o.status)));
      })
      .catch((e: Error) => toast(e.message));
  }, [ym]);

  const op = brandStores(stores);
  const days = lastDay(ym);
  const os = (all ?? []).filter((o) => !stf || o.storeId === stf);
  const pos = prev.filter((o) => !stf || o.storeId === stf);
  const amt = sum(os.map((o) => o.total));
  const pamt = sum(pos.map((o) => o.total));
  const ordered = new Set(os.map((o) => o.storeId));
  const byDay = Array.from({ length: days }, (_, i) => {
    const d = `${ym}-${String(i + 1).padStart(2, '0')}`;
    const x = os.filter((o) => o.orderDate === d);
    return { d, n: x.length, a: sum(x.map((o) => o.total)) };
  });
  const mx = Math.max(1, ...byDay.map((b) => b.a));
  const pm = new Map<string, { q: number; a: number }>();
  os.forEach((o) =>
    o.items.forEach((i) => {
      const x = pm.get(i.name) ?? { q: 0, a: 0 };
      x.q += i.qty;
      x.a += i.amount;
      pm.set(i.name, x);
    }),
  );
  const prod = [...pm.entries()].sort((a, b) => b[1].a - a[1].a).slice(0, 12);
  const [y, m] = ym.split('-').map(Number);

  return (
    <>
      <div className="row">
        <button className="btn sm" onClick={() => setYm(addYm(ym, -1))}>
          ‹
        </button>
        <b>
          {y}년 {m}월 발주 현황
        </b>
        <button className="btn sm" onClick={() => setYm(addYm(ym, 1))}>
          ›
        </button>
        <span className="grow" />
        <span className="sm mut">취소 · 반려 제외 · 금액은 부가세 포함</span>
      </div>
      <div className="seg" style={{ flexWrap: 'wrap' }}>
        {[{ id: '', name: '전체' }, ...op].map((s) => (
          <button key={s.id} className={stf === s.id ? 'on' : ''} onClick={() => setStf(s.id)}>
            {s.name}
          </button>
        ))}
      </div>
      {!all ? (
        <Card>
          <Empty>불러오는 중…</Empty>
        </Card>
      ) : (
        <>
          <div className="grid g4">
            <Kpi label="발주 건수" value={`${os.length}건`} sub={`전월 ${pos.length}건`} />
            <Kpi
              label="발주 금액"
              value={man(amt)}
              sub={pamt ? `전월 대비 ${amt >= pamt ? '▲' : '▼'} ${Math.abs(Math.round((amt / pamt - 1) * 100))}%` : '전월 기록 없음'}
            />
            <Kpi label="제때 · 앱" value={`${os.filter((o) => o.source === 'JETTE').length} · ${os.filter((o) => o.source === 'DIRECT').length}건`} sub="제때는 매일 수집" />
            <Kpi
              label="발주 매장"
              value={`${op.filter((s) => ordered.has(s.id)).length} / ${op.length}곳`}
              sub={`미발주 ${op.filter((s) => !ordered.has(s.id)).length}곳`}
            />
          </div>
          <Card title="일별 발주 금액">
            <div className="bars" style={{ height: 140 }}>
              {byDay.map((b) => (
                <div key={b.d} className="b" title={`${b.d}: ${b.n}건 · ${won(b.a)}`}>
                  <i style={{ height: Math.round((b.a / mx) * 110) }} />
                  <span>{Number(b.d.slice(8)) % 5 === 1 || Number(b.d.slice(8)) === days ? Number(b.d.slice(8)) : ''}</span>
                </div>
              ))}
            </div>
          </Card>
          <div className="grid g2" style={{ gridTemplateColumns: '1fr 1.4fr' }}>
            <Card title="많이 나간 품목" right={<span className="xs mut">품목 기록이 있는 발주만</span>}>
              {prod.length ? (
                <table>
                  <tbody>
                    {prod.map(([n, v]) => (
                      <tr key={n}>
                        <td className="sm">{n}</td>
                        <td className="n sm">{v.q}개</td>
                        <td className="n b sm">{man(v.a)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <Empty>—</Empty>
              )}
            </Card>
            <Card title="매장별 발주">
              <div className="tw">
                <table className="mgrid">
                  <thead>
                    <tr>
                      <th align="left">매장</th>
                      <th className="n">건수</th>
                      <th className="n">금액</th>
                      <th>최근 발주</th>
                    </tr>
                  </thead>
                  <tbody>
                    {op
                      .filter((s) => !stf || s.id === stf)
                      .map((s) => {
                        const x = os.filter((o) => o.storeId === s.id);
                        const last = x.map((o) => o.orderDate).sort().pop();
                        return (
                          <tr key={s.id}>
                            <td>{s.name}</td>
                            <td className="n">{x.length}</td>
                            <td className="n b">{man(sum(x.map((o) => o.total)))}</td>
                            <td className="sm mut">{last ? dayLabel(last) : '–'}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </>
      )}
    </>
  );
}

// ───────── 오늘 발주

function TodayTab({
  orders,
  cutoff,
  stores,
  canWrite,
  onChanged,
  onProxy,
}: {
  orders: Order[] | null;
  cutoff: Cutoff | null;
  stores: Store[];
  canWrite: boolean;
  onChanged: () => void;
  onProxy: () => void;
}) {
  if (!orders || !cutoff)
    return (
      <Card>
        <Empty>불러오는 중…</Empty>
      </Card>
    );
  const os = orders.filter((o) => o.orderDate === cutoff.today);
  const live = os.filter((o) => !DEAD.includes(o.status));
  const agg = new Map<string, { q: number; u: string | null }>();
  live.forEach((o) =>
    o.items.forEach((i) => {
      const x = agg.get(i.name) ?? { q: 0, u: i.unit };
      x.q += i.qty;
      agg.set(i.name, x);
    }),
  );
  const ordered = new Set(live.map((o) => o.storeId));
  const miss = brandStores(stores).filter((s) => !ordered.has(s.id));

  return (
    <div className="grid g2" style={{ gridTemplateColumns: '1.5fr 1fr' }}>
      <div>
        <div className="row" style={{ marginBottom: 10 }}>
          <b>
            오늘 {dayLabel(cutoff.today)} 발주 {live.length}건 · {won(sum(live.map((o) => o.total)))}
          </b>
          <span className="grow" />
          {canWrite && (
            <button className="btn sm" onClick={onProxy}>
              + 본사 대리 발주
            </button>
          )}
        </div>
        {os.length ? (
          os.map((o) => <OrderRow key={o.id} o={o} actions={canWrite} cutoff={cutoff} onChanged={onChanged} />)
        ) : (
          <Card>
            <Empty>아직 오늘 발주가 없습니다</Empty>
          </Card>
        )}
      </div>
      <div className="col">
        <Card title="출고 합계 (품목별)">
          {agg.size ? (
            <table>
              <tbody>
                {[...agg.entries()].map(([n, v]) => (
                  <tr key={n}>
                    <td>{n}</td>
                    <td className="n b">
                      {v.q} <span className="mut">{v.u}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty>—</Empty>
          )}
        </Card>
        <Card title={`미발주 매장 ${miss.length}곳`}>
          {miss.length ? (
            miss.map((s) => (
              <div key={s.id} className="row" style={{ padding: '4px 0' }}>
                <span className="grow">{s.name}</span>
                {s.ownerPhone && (
                  <a className="btn sm ghost" href={`tel:${s.ownerPhone}`}>
                    전화
                  </a>
                )}
              </div>
            ))
          ) : (
            <Empty>모두 발주했습니다</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}

// ───────── 발주 내역

function HistTab({
  orders,
  stores,
  cutoff,
  canWrite,
  onChanged,
}: {
  orders: Order[] | null;
  stores: Store[];
  cutoff: Cutoff | null;
  canWrite: boolean;
  onChanged: () => void;
}) {
  const [store, setStore] = useState('');
  const [from, setFrom] = useState(() => {
    const d = new Date(Date.now() - 14 * 86_400_000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(d);
  });
  if (!orders)
    return (
      <Card>
        <Empty>불러오는 중…</Empty>
      </Card>
    );
  const os = orders.filter((o) => o.orderDate >= from && (!store || o.storeId === store));
  const shown = os.slice(0, 200);
  return (
    <>
      <div className="row wrap">
        <select style={{ width: 180 }} value={store} onChange={(e) => setStore(e.target.value)}>
          <option value="">전체 매장</option>
          {stores
            .filter((s) => s.status !== 'CLOSED')
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
        <input type="date" style={{ width: 160 }} value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="mut sm">
          부터 · {os.length}건 · {won(sum(os.filter((o) => !DEAD.includes(o.status)).map((o) => o.total)))}
          {os.length > shown.length ? ` · 최근 ${shown.length}건만 표시` : ''}
        </span>
      </div>
      {shown.length ? (
        shown.map((o) => <OrderRow key={o.id} o={o} actions={canWrite} cutoff={cutoff} onChanged={onChanged} />)
      ) : (
        <Card>
          <Empty>발주 내역이 없습니다</Empty>
        </Card>
      )}
    </>
  );
}

// ───────── 품목 관리

function ProductTab({ products, canWrite, onChanged }: { products: Product[]; canWrite: boolean; onChanged: () => void }) {
  const [edit, setEdit] = useState<Partial<Product> | null>(null);
  return (
    <Card
      title="물류 품목"
      right={
        canWrite && (
          <button className="btn sm" onClick={() => setEdit({ category: 'SUPPLY', taxable: true, vatIncluded: false, active: true })}>
            + 품목 추가
          </button>
        )
      }
    >
      <div className="note" style={{ marginBottom: 10 }}>
        제때 발주 기록에서 실제로 시킨 품목과 최근 공급가로 만든 초안입니다. 점주에게는 부가세 포함 가격으로 보여요. 매입가(원가)를 넣으면 마진이 계산됩니다.
      </div>
      {!products.length ? (
        <Empty>품목이 없습니다</Empty>
      ) : (
        <div className="tw">
          <table>
            <thead>
              <tr>
                <th align="left">품목</th>
                <th align="left">구분</th>
                <th align="left">분류</th>
                <th className="n">공급가</th>
                <th className="n">점주가(부가세 포함)</th>
                <th className="n">매입가</th>
                <th className="n">마진</th>
                <th>판매</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className={p.active ? '' : 'mut'}>
                  <td>
                    {p.name} <span className="xs mut">{p.unit}</span>
                  </td>
                  <td>{p.category === 'REQUIRED' ? <span className="tag yel">구입강제</span> : '부재료'}</td>
                  <td className="sm">{p.group ?? ''}</td>
                  <td className="n">
                    {won(p.price)}
                    {!p.taxable && <span className="xs mut"> 면세</span>}
                  </td>
                  <td className="n">{won(gross(p))}</td>
                  <td className="n">{p.cost == null ? '–' : won(p.cost)}</td>
                  <td className="n">{p.cost == null || !p.price ? '' : `${(((p.price - p.cost) / p.price) * 100).toFixed(1)}%`}</td>
                  <td>{p.active ? <span className="tag grn">판매</span> : <span className="tag">중지</span>}</td>
                  <td align="right">
                    <button className="btn sm ghost" onClick={() => setEdit(p)}>
                      {canWrite ? '수정' : '보기'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <ProductForm
          p={edit}
          canWrite={canWrite}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

function ProductForm({
  p,
  canWrite,
  onClose,
  onSaved,
}: {
  p: Partial<Product>;
  canWrite: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState(p);
  const set = <K extends keyof Product>(k: K, v: Product[K] | null) => setF((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === '' ? null : Number(v.replace(/\D/g, '')));

  const save = async () => {
    if (!f.name || f.price == null) return toast('품목명과 공급가를 넣어 주세요');
    const body = {
      name: f.name,
      unit: f.unit ?? '',
      category: f.category,
      group: f.group ?? undefined,
      price: f.price,
      taxable: f.taxable,
      vatIncluded: f.vatIncluded,
      cost: f.cost ?? undefined,
      supplier: f.supplier ?? undefined,
      active: f.active,
      note: f.note ?? undefined,
    };
    try {
      await api(f.id ? `products/${f.id}` : 'products', { method: f.id ? 'PATCH' : 'POST', body });
      toast('저장했습니다');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  return (
    <div className="modal show" onClick={(e) => e.target === e.currentTarget && onClose()} style={{ display: 'flex' }}>
      <div className="box">
        <h2>{f.id ? '품목 수정' : '품목 추가'}</h2>
        <div className="col" style={{ gap: 10 }}>
          <div className="grid g3">
            <div>
              <label>품목명</label>
              <input value={f.name ?? ''} readOnly={!canWrite} onChange={(e) => set('name', e.target.value)} />
            </div>
            <div>
              <label>단위</label>
              <input value={f.unit ?? ''} readOnly={!canWrite} placeholder="BOX, PK, 5.4kg" onChange={(e) => set('unit', e.target.value)} />
            </div>
            <div>
              <label>구분</label>
              <select value={f.category} disabled={!canWrite} onChange={(e) => set('category', e.target.value as Product['category'])}>
                <option value="REQUIRED">구입강제</option>
                <option value="SUPPLY">부재료</option>
              </select>
            </div>
          </div>
          <div className="grid g3">
            <div>
              <label>공급가 (원, 부가세 {f.vatIncluded ? '포함' : '별도'})</label>
              <input inputMode="numeric" value={f.price ?? ''} readOnly={!canWrite} onChange={(e) => set('price', num(e.target.value))} />
            </div>
            <div>
              <label>매입가 (원가)</label>
              <input inputMode="numeric" value={f.cost ?? ''} readOnly={!canWrite} onChange={(e) => set('cost', num(e.target.value))} />
            </div>
            <div>
              <label>분류</label>
              <input value={f.group ?? ''} readOnly={!canWrite} placeholder="수산 · 공산 · 소모품" onChange={(e) => set('group', e.target.value)} />
            </div>
          </div>
          <div className="grid g3">
            <div>
              <label>거래처</label>
              <input value={f.supplier ?? ''} readOnly={!canWrite} onChange={(e) => set('supplier', e.target.value)} />
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <label>점주에게 보일 메모</label>
              <input value={f.note ?? ''} readOnly={!canWrite} onChange={(e) => set('note', e.target.value)} />
            </div>
          </div>
          <div className="row wrap" style={{ gap: 16 }}>
            <label className="row" style={{ color: 'inherit' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={!!f.taxable} disabled={!canWrite} onChange={(e) => set('taxable', e.target.checked)} /> 과세 품목
            </label>
            <label className="row" style={{ color: 'inherit' }}>
              <input type="checkbox" style={{ width: 'auto' }} checked={!!f.active} disabled={!canWrite} onChange={(e) => set('active', e.target.checked)} /> 판매 중
            </label>
            <span className="sm mut">점주가 {won(gross({ price: f.price ?? 0, taxable: !!f.taxable, vatIncluded: !!f.vatIncluded }))}</span>
          </div>
          {f.jetteName && <div className="xs mut">제때 품목명: {f.jetteName}</div>}
          <div className="row">
            {canWrite && (
              <button className="btn pri" onClick={save}>
                저장
              </button>
            )}
            <button className="btn ghost" onClick={onClose}>
              닫기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ───────── 점주 안내

function PortalTab({ canWrite }: { canWrite: boolean }) {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    api<{ notice?: string }>('orders/settings')
      .then((s) => setNotice(s.notice ?? ''))
      .catch((e: Error) => toast(e.message));
  }, []);
  const save = async () => {
    try {
      await api('orders/settings', { method: 'PUT', body: { notice } });
      toast('저장했습니다');
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <div className="grid g2">
      <Card title="발주 화면 안내 문구">
        <div className="sm mut" style={{ marginBottom: 8 }}>
          점주 포털 발주 탭 맨 위에 보입니다. 휴무 · 배송 변경 · 단가 변경 같은 안내를 적어 주세요.
        </div>
        <textarea rows={5} value={notice ?? ''} readOnly={!canWrite} onChange={(e) => setNotice(e.target.value)} />
        {canWrite && (
          <button className="btn sm" style={{ marginTop: 8 }} onClick={save} disabled={notice == null}>
            저장
          </button>
        )}
      </Card>
      <Card title="점주 PIN">
        <div className="sm mut">
          점주 계정과 PIN 발급은 <b>설정 → 점주 계정</b>에서 합니다. 점주는 매장을 고르고 PIN을 넣으면 자기 매장 발주와 마감 전 취소만 할 수 있어요.
        </div>
      </Card>
    </div>
  );
}

// ───────── 본사 대리 발주

function ProxyForm({
  stores,
  products,
  onClose,
  onDone,
}: {
  stores: Store[];
  products: Product[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [storeId, setStoreId] = useState(stores[0]?.id ?? '');
  const [qty, setQty] = useState<Record<string, number>>({});
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const total = sum(products.map((p) => (qty[p.id] ?? 0) * gross(p)));

  const submit = async () => {
    const items = Object.entries(qty)
      .filter(([, q]) => q > 0)
      .map(([productId, q]) => ({ productId, qty: q }));
    if (!items.length) return toast('수량을 넣어 주세요');
    setBusy(true);
    try {
      const r = await api<{ no: string }>('orders', { body: { storeId, items, memo } });
      toast(`${r.no} 발주 접수`);
      onDone();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal show" onClick={(e) => e.target === e.currentTarget && onClose()} style={{ display: 'flex' }}>
      <div className="box">
        <h2>본사 대리 발주</h2>
        <div className="col" style={{ gap: 10 }}>
          <div>
            <label>매장</label>
            <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              {stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="tw" style={{ maxHeight: '45vh', overflow: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th align="left">품목</th>
                  <th className="n">단가(부가세 포함)</th>
                  <th className="n" style={{ width: 100 }}>
                    수량
                  </th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td>
                      {p.name} <span className="mut xs">{p.unit}</span>
                    </td>
                    <td className="n">{won(gross(p))}</td>
                    <td>
                      <input
                        type="number"
                        min={0}
                        max={999}
                        value={qty[p.id] ?? 0}
                        onChange={(e) => setQty((q) => ({ ...q, [p.id]: Math.max(0, Math.min(999, Number(e.target.value) || 0)) }))}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <label>메모</label>
            <input value={memo} placeholder="선택" onChange={(e) => setMemo(e.target.value)} />
          </div>
          <div className="row">
            <b>{won(total)}</b>
            <span className="grow" />
            <button className="btn ghost" onClick={onClose}>
              닫기
            </button>
            <button className="btn pri" onClick={submit} disabled={busy}>
              발주 넣기
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
