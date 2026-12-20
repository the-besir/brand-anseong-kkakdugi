'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card, Empty, Kpi, Modal, Select, toast, SkTable, SkForm, ChipBar } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { won } from '@/lib/format';
import { ExpTab, LogiProfTab, RoysetTab } from './extra-tabs';
import { HqPlTab } from './hq-pl';
import { OwnerPlTab } from './owner-pl';
import { useSkin } from '@/design/skin';
import { AcctN, type AcctLegacyRender } from './v2/acct-n';

type Kind = 'ROYALTY' | 'SUPPLY' | 'OPEN' | 'ETC';
type BStatus = 'DRAFT' | 'ISSUED' | 'PAID' | 'PARTIAL' | 'CANCELED' | 'OVERDUE';
interface BillBrief {
  id: string;
  no: string;
  amount: number;
  paid: number;
  dueAt: string | null;
  status: BStatus;
}
interface Bill extends BillBrief {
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
  /** 상세에서만: 인쇄 · 보내기용 */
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
interface Summary {
  receivable: number;
  openCount: number;
  overdue: number;
  issuedThisMonth: number;
  paidThisMonth: number;
  bank: string | null;
}
interface Settings {
  bank?: string;
  hqBizNo?: string;
  royaltyDueDay: number;
  supplyDueDay: number;
  openFees: { join: number; edu: number; deposit: number };
}
interface Store {
  id: string;
  name: string;
  type: string;
  status: string;
}

const TABS = [
  ['pl', '본사 손익'],
  ['opl', '점주 손익'],
  ['royset', '로열티'],
  ['logiprof', '물류 수익'],
  ['roy', '로열티 청구'],
  ['logi', '물류비 청구'],
  ['open', '오픈비 청구'],
  ['ar', '미수 · 입금'],
  ['exp', '비용'],
  ['tax', '세금계산서 · 내보내기'],
  ['set', '회계 설정'],
] as const;
type Tab = (typeof TABS)[number][0];

const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const ymLabel = (ym: string) => `${ym.slice(0, 4)}년 ${Number(ym.slice(5))}월`;
const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');

function StatusTag({ b }: { b: BillBrief | null }) {
  if (!b) return <span className="tag">미발행</span>;
  if (b.status === 'PAID') return <span className="tag grn">입금 완료</span>;
  if (b.status === 'CANCELED') return <span className="tag">취소</span>;
  if (b.status === 'PARTIAL') return <span className="tag yel">일부 입금 · {won(b.amount - b.paid)} 남음</span>;
  if (b.status === 'OVERDUE') return <span className="tag red">연체 · 기한 {md(b.dueAt)}</span>;
  return <span className="tag yel">청구 · 기한 {md(b.dueAt)}</span>;
}

function MonthNav({ ym, setYm, title }: { ym: string; setYm: (v: string) => void; title: string }) {
  return (
    <>
      <button className="btn sm" onClick={() => setYm(addYm(ym, -1))}>
        ‹
      </button>
      <b>
        {ymLabel(ym)} {title}
      </b>
      <button className="btn sm" onClick={() => setYm(addYm(ym, 1))}>
        ›
      </button>
    </>
  );
}

/** 회계. ?skin=n 이면 2차 화면(v2/acct-n.tsx), 아니면 옛 화면 */
export default function AcctPage() {
  const skin = useSkin();
  return skin === 'n' ? <AcctN legacy={legacyTab} Bill={BillModal} /> : <AcctLegacy />;
}

/** 2차 화면에서 아직 새로 만들지 않은 탭은 옛 본문을 그대로 그린다 (처리 함수 · API 도 옛 것 그대로) */
const legacyTab: AcctLegacyRender = (tab, c) => {
  switch (tab) {
    case 'pl':
      return <HqPlTab />;
    case 'opl':
      return <OwnerPlTab />;
    case 'royset':
      return <RoysetTab onGoRoy={() => c.go('roy')} />;
    case 'logiprof':
      return <LogiProfTab />;
    case 'exp':
      return <ExpTab />;
    case 'roy':
      return <RoyaltyTab canWrite={c.canWrite} tick={c.tick} onChanged={c.changed} onOpen={c.openBill} />;
    case 'logi':
      return <SupplyTab canWrite={c.canWrite} tick={c.tick} onChanged={c.changed} onOpen={c.openBill} />;
    case 'open':
      return <OpenTab canWrite={c.canWrite} tick={c.tick} onChanged={c.changed} onOpen={c.openBill} />;
    case 'ar':
      return <ArTab tick={c.tick} onOpen={c.openBill} />;
    case 'tax':
      return <TaxTab />;
    case 'set':
      return <SettingsTab canWrite={c.canWrite} onSaved={c.changed} />;
  }
};

/** 회계 옛 화면: 기존 본사앱 viewAcct (본사 손익 · 점주 손익 · 로열티 · 물류 수익 · 청구 · 미수 · 비용 · 세금계산서 · 설정) */
function AcctLegacy() {
  const { me } = useMe();
  const canWrite = me?.access.acct === 'WRITE';
  const [tab, setTab] = useState<Tab>('pl');
  const [sum, setSum] = useState<Summary | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const changed = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    api<Summary>('billing/summary')
      .then(setSum)
      .catch((e: Error) => toast(e.message));
  }, [tick]);

  return (
    <div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi
          label="미수금"
          value={sum ? <span className={sum.openCount ? 'red' : ''}>{won(sum.receivable)}</span> : '–'}
          sub={
            sum ? (
              <>
                {sum.openCount}건{sum.overdue ? <span className="red"> · 연체 {sum.overdue}건</span> : ''}
              </>
            ) : undefined
          }
        />
        <Kpi label="이번 달 청구" value={sum ? won(sum.issuedThisMonth) : '–'} />
        <Kpi label="이번 달 입금" value={sum ? won(sum.paidThisMonth) : '–'} />
        <Kpi
          label="입금 계좌"
          value={sum?.bank ? sum.bank.split('/')[0] : <span className="yel sm">미설정</span>}
          sub={
            <a href="#" className="blu" onClick={(e) => (e.preventDefault(), setTab('set'))}>
              회계 설정
            </a>
          }
        />
      </div>
      <div className="tabs">
        {TABS.map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="col" style={{ gap: 14 }}>
      {tab === 'pl' && <HqPlTab />}
      {tab === 'opl' && <OwnerPlTab />}
      {tab === 'royset' && <RoysetTab onGoRoy={() => setTab('roy')} />}
      {tab === 'logiprof' && <LogiProfTab />}
      {tab === 'exp' && <ExpTab />}
      {tab === 'roy' && <RoyaltyTab canWrite={canWrite} tick={tick} onChanged={changed} onOpen={setOpen} />}
      {tab === 'logi' && <SupplyTab canWrite={canWrite} tick={tick} onChanged={changed} onOpen={setOpen} />}
      {tab === 'open' && <OpenTab canWrite={canWrite} tick={tick} onChanged={changed} onOpen={setOpen} />}
      {tab === 'ar' && <ArTab tick={tick} onOpen={setOpen} />}
      {tab === 'tax' && <TaxTab />}
      {tab === 'set' && <SettingsTab canWrite={canWrite} onSaved={changed} />}
      </div>
      {open && <BillModal id={open} canWrite={canWrite} bank={sum?.bank ?? null} onClose={() => setOpen(null)} onChanged={changed} />}
    </div>
  );
}

// ───────── 로열티 · 물류비

interface RoyRow {
  storeId: string;
  name: string;
  ownerName: string | null;
  sales: number | null;
  salesSource: 'monthly' | 'daily' | null;
  royaltyType: 'RATE' | 'FIXED' | 'NONE';
  royaltyValue: number | null;
  amount: number | null;
  bill: BillBrief | null;
}
interface SupRow {
  storeId: string;
  name: string;
  type: string;
  orders: number;
  amount: number;
  jetteOrders: number;
  jetteAmount: number;
  bill: BillBrief | null;
}

function useIssue(onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const issue = async (kind: 'ROYALTY' | 'SUPPLY', period: string, storeId?: string) => {
    if (!storeId && !confirm(`${ymLabel(period)} 미발행 매장 전체 청구서를 만들까요? 점주 앱에 바로 보여요.`)) return;
    setBusy(true);
    try {
      const r = await api<{ made: string[] }>('billing/issue', { body: { kind, period, storeId } });
      toast(r.made.length ? `청구서 ${r.made.length}건을 만들었어요` : '새로 만들 청구서가 없어요');
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return { busy, issue };
}

function RoyaltyTab({ canWrite, tick, onChanged, onOpen }: TabProps) {
  const [ym, setYm] = useState(addYm(kstToday().slice(0, 7), -1));
  const [d, setD] = useState<{ due: string; rows: RoyRow[] } | null>(null);
  const { busy, issue } = useIssue(onChanged);
  useEffect(() => {
    setD(null);
    api<{ due: string; rows: RoyRow[] }>(`billing/royalty?period=${ym}`)
      .then(setD)
      .catch((e: Error) => toast(e.message));
  }, [ym, tick]);
  return (
    <>
      <div className="row wrap">
        <MonthNav ym={ym} setYm={setYm} title="매출분 로열티" />
        <span className="grow" />
        {d && <span className="sm mut">납부 기한 {d.due}</span>}
        {canWrite && (
          <button className="btn pri sm" disabled={busy || !d?.rows.some((r) => !r.bill && r.amount)} onClick={() => void issue('ROYALTY', ym)}>
            미발행 전체 청구서 만들기
          </button>
        )}
      </div>
      <Card>
        {!d ? (
          <SkTable rows={6} cols={6} title={false} card={false} />
        ) : !d.rows.length ? (
          <Empty>가맹점이 없어요</Empty>
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th align="left">가맹점</th>
                  <th align="left">점주</th>
                  <th className="n">매출</th>
                  <th className="n">요율</th>
                  <th className="n">청구액 (부가세 포함)</th>
                  <th align="left">상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.storeId}>
                    <td>{r.name}</td>
                    <td>{r.ownerName ?? '–'}</td>
                    <td className="n">
                      {r.sales == null ? <span className="mut">매출 없음</span> : won(r.sales)}
                      {r.salesSource === 'daily' && <div className="xs mut">일매출 합계</div>}
                    </td>
                    <td className="n">{r.royaltyType === 'RATE' ? `${r.royaltyValue}%` : r.royaltyType === 'FIXED' ? '정액' : '없음'}</td>
                    <td className="n b">{r.amount == null ? '–' : won(r.amount)}</td>
                    <td>
                      <StatusTag b={r.bill} />
                    </td>
                    <td align="right">
                      {r.bill ? (
                        <button className="btn sm" onClick={() => onOpen(r.bill!.id)}>
                          청구서
                        </button>
                      ) : (
                        canWrite &&
                        !!r.amount && (
                          <button className="btn sm pri" disabled={busy} onClick={() => void issue('ROYALTY', ym, r.storeId)}>
                            청구서 만들기
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="b">합계</td>
                  <td />
                  <td className="n">{won(d.rows.reduce((a, r) => a + (r.sales ?? 0), 0))}</td>
                  <td />
                  <td className="n b">{won(d.rows.reduce((a, r) => a + (r.amount ?? 0), 0))}</td>
                  <td colSpan={2} className="sm mut">
                    발행 {d.rows.filter((r) => r.bill).length} · 입금 {d.rows.filter((r) => r.bill?.status === 'PAID').length}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="note">
        청구액 = 가맹점 월 매출 × 계약 요율(현행 2.2%, 부가세 포함), 천 원 단위 반올림. 요율은 매장 정보에서 바꿔요. 청구서를 만들면 점주 앱 정산 탭에 바로 보이고 알림이 가요.
      </div>
    </>
  );
}

function SupplyTab({ canWrite, tick, onChanged, onOpen }: TabProps) {
  const [ym, setYm] = useState(addYm(kstToday().slice(0, 7), -1));
  const [d, setD] = useState<{ due: string; rows: SupRow[] } | null>(null);
  const { busy, issue } = useIssue(onChanged);
  useEffect(() => {
    setD(null);
    api<{ due: string; rows: SupRow[] }>(`billing/supply?period=${ym}`)
      .then(setD)
      .catch((e: Error) => toast(e.message));
  }, [ym, tick]);
  return (
    <>
      <div className="row wrap">
        <MonthNav ym={ym} setYm={setYm} title="물류비" />
        <span className="grow" />
        {d && <span className="sm mut">납부 기한 {d.due}</span>}
        {canWrite && (
          <button className="btn pri sm" disabled={busy || !d?.rows.some((r) => !r.bill && r.amount)} onClick={() => void issue('SUPPLY', ym)}>
            미발행 전체 청구서 만들기
          </button>
        )}
      </div>
      <Card>
        {!d ? (
          <SkTable rows={6} cols={5} title={false} card={false} />
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th align="left">매장</th>
                  <th align="left">구분</th>
                  <th className="n">앱 발주</th>
                  <th className="n">청구할 물류비 (부가세 포함)</th>
                  <th className="n">참고: 제때 발주</th>
                  <th align="left">상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.storeId}>
                    <td>{r.name}</td>
                    <td>{r.type === 'DIRECT' ? '직영' : '가맹'}</td>
                    <td className="n">{r.orders}건</td>
                    <td className="n b">{r.amount ? won(r.amount) : <span className="mut">–</span>}</td>
                    <td className="n mut sm">{r.jetteOrders ? `${r.jetteOrders}건 · ${won(r.jetteAmount)}` : '–'}</td>
                    <td>{(r.amount > 0 || r.bill) && <StatusTag b={r.bill} />}</td>
                    <td align="right">
                      {r.bill ? (
                        <button className="btn sm" onClick={() => onOpen(r.bill!.id)}>
                          청구서
                        </button>
                      ) : (
                        canWrite &&
                        r.amount > 0 && (
                          <button className="btn sm pri" disabled={busy} onClick={() => void issue('SUPPLY', ym, r.storeId)}>
                            청구서 만들기
                          </button>
                        )
                      )}
                    </td>
                  </tr>
                ))}
                <tr>
                  <td className="b">합계</td>
                  <td />
                  <td className="n">{d.rows.reduce((a, r) => a + r.orders, 0)}건</td>
                  <td className="n b">{won(d.rows.reduce((a, r) => a + r.amount, 0))}</td>
                  <td className="n mut sm">{won(d.rows.reduce((a, r) => a + r.jetteAmount, 0))}</td>
                  <td colSpan={2} />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="note">
        점주 앱으로 받은 발주(취소 · 반려 제외)를 매장별로 합쳐 한 번 청구해요. <b>제때 발주는 제때에서 따로 정산</b>되므로(기존 점주앱 안내) 청구에 넣지 않고 참고로만 보여요. 앱 발주도 제때로 넘겨 제때에서 정산한다면 이 탭은 쓰지 않아도 돼요. 직영점은 내부 정산용이에요.
      </div>
    </>
  );
}

// ───────── 오픈비

function OpenTab({ canWrite, tick, onChanged, onOpen }: TabProps) {
  const [stores, setStores] = useState<Store[]>([]);
  const [list, setList] = useState<Bill[] | null>(null);
  const [fees, setFees] = useState<Settings['openFees'] | null>(null);
  const [f, setF] = useState({ storeId: '', join: '', edu: '', deposit: '', use: { join: true, edu: true, deposit: true }, xName: '', xAmt: '', due: addDays(kstToday(), 7) });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Store[]>('stores')
      .then((s) => {
        const ok = s.filter((x) => x.type !== 'PARTNER' && x.status !== 'CLOSED');
        setStores(ok);
        setF((v) => ({ ...v, storeId: v.storeId || ok.find((x) => x.status === 'PREPARING')?.id || ok[0]?.id || '' }));
      })
      .catch((e: Error) => toast(e.message));
    api<Settings>('billing/settings')
      .then((s) => {
        setFees(s.openFees);
        setF((v) => ({ ...v, join: String(s.openFees.join), edu: String(s.openFees.edu), deposit: String(s.openFees.deposit) }));
      })
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    api<Bill[]>('billing/bills?filter=all')
      .then((b) => setList(b.filter((x) => x.kind === 'OPEN')))
      .catch((e: Error) => toast(e.message));
  }, [tick]);

  const n = (v: string) => Number(v.replace(/\D/g, '')) || 0;
  const make = async () => {
    const items = [
      f.use.join && n(f.join) && { name: '가맹 가입비', amount: n(f.join) },
      f.use.edu && n(f.edu) && { name: '교육비', amount: n(f.edu) },
      f.use.deposit && n(f.deposit) && { name: '계약이행보증금', amount: n(f.deposit), taxable: false },
      f.xName.trim() && n(f.xAmt) && { name: f.xName.trim(), amount: n(f.xAmt) },
    ].filter(Boolean);
    if (!f.storeId) return toast('매장을 골라 주세요');
    if (!items.length) return toast('청구할 항목을 골라 주세요');
    setBusy(true);
    try {
      const b = await api<Bill>('billing/manual', { body: { kind: 'OPEN', storeId: f.storeId, items, dueAt: f.due } });
      toast(`${b.no} 청구서를 만들었어요`);
      onChanged();
      onOpen(b.id);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const line = (k: 'join' | 'edu' | 'deposit', label: string) => (
    <div className="row">
      <label className="row" style={{ margin: 0, flex: 1, color: 'inherit' }}>
        <input type="checkbox" style={{ width: 'auto' }} checked={f.use[k]} onChange={(e) => setF({ ...f, use: { ...f.use, [k]: e.target.checked } })} /> {label}
      </label>
      <input style={{ width: 150, textAlign: 'right' }} inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') })} />원
    </div>
  );

  return (
    <div className="grid g2" style={{ gridTemplateColumns: '1fr 1.3fr' }}>
      <Card title="가맹점 오픈비 청구서 만들기">
        {!canWrite ? (
          <Empty>회계 수정 권한이 있어야 만들 수 있어요</Empty>
        ) : (
          <div className="col" style={{ gap: 10 }}>
            <div>
              <label>매장</label>
              <Select value={f.storeId} onChange={(v) => setF({ ...f, storeId: v })} options={stores.map((s) => ({ value: s.id, label: s.status === 'PREPARING' ? `${s.name} (오픈준비)` : s.name }))} />
              <div className="xs mut" style={{ marginTop: 4 }}>
                신규 가맹점은 매장 메뉴에서 먼저 &quot;오픈준비&quot;로 추가해 주세요.
              </div>
            </div>
            {line('join', '가맹 가입비')}
            {line('edu', '교육비')}
            {line('deposit', '계약이행보증금 (예치금 · 세금계산서 제외)')}
            <div>
              <label>기타 항목 (선택)</label>
              <div className="row">
                <input placeholder="예: 인테리어 감리비" value={f.xName} onChange={(e) => setF({ ...f, xName: e.target.value })} />
                <input style={{ width: 150, textAlign: 'right' }} inputMode="numeric" placeholder="금액" value={f.xAmt} onChange={(e) => setF({ ...f, xAmt: e.target.value.replace(/\D/g, '') })} />
              </div>
            </div>
            <div>
              <label>납부 기한</label>
              <input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />
            </div>
            <button className="btn pri" onClick={make} disabled={busy}>
              오픈비 청구서 만들기
            </button>
            {fees && (
              <div className="xs mut">
                기본값은 현행 가맹계약서 기준이에요 (가입비 {won(fees.join)} · 교육비 {won(fees.edu)} · 보증금 {won(fees.deposit)}). 회계 설정에서 바꿀 수 있어요.
              </div>
            )}
          </div>
        )}
      </Card>
      <Card title="오픈비 청구 내역">
        {!list ? (
          <SkTable rows={3} cols={4} title={false} card={false} />
        ) : !list.length ? (
          <Empty>아직 오픈비 청구서가 없어요</Empty>
        ) : (
          <table>
            <tbody>
              {list.map((b) => (
                <tr key={b.id}>
                  <td className="xs">{b.no}</td>
                  <td>{b.storeName}</td>
                  <td className="n b">{won(b.amount)}</td>
                  <td>
                    <StatusTag b={b} />
                  </td>
                  <td align="right">
                    <button className="btn sm" onClick={() => onOpen(b.id)}>
                      청구서
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

// ───────── 미수 · 입금

function ArTab({ tick, onOpen }: { tick: number; onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<'open' | 'paid' | 'all'>('open');
  const [list, setList] = useState<Bill[] | null>(null);
  const [ar, setAr] = useState<{ storeId: string; name: string; amount: number; overdue: number; count: number }[]>([]);
  useEffect(() => {
    setList(null);
    api<Bill[]>(`billing/bills?filter=${filter}`)
      .then(setList)
      .catch((e: Error) => toast(e.message));
  }, [filter, tick]);
  useEffect(() => {
    api<typeof ar>('billing/receivables')
      .then(setAr)
      .catch((e: Error) => toast(e.message));
  }, [tick]);
  return (
    <div className="grid g2" style={{ gridTemplateColumns: '1.6fr 1fr' }}>
      <Card
        title="청구서"
        right={
          <ChipBar
            label="청구서 상태"
            items={[
              ['open', '미수'],
              ['paid', '입금'],
              ['all', '전체'],
            ] as const}
            value={filter}
            onChange={setFilter}
          />
        }
      >
        {!list ? (
          <SkTable rows={6} cols={6} title={false} card={false} />
        ) : !list.length ? (
          <Empty>해당 청구서가 없어요</Empty>
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th align="left">번호</th>
                  <th align="left">구분</th>
                  <th align="left">매장</th>
                  <th align="left">기간</th>
                  <th className="n">금액</th>
                  <th align="left">상태</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id}>
                    <td className="xs">{b.no}</td>
                    <td>{b.kindName}</td>
                    <td>{b.storeName}</td>
                    <td className="xs">{b.period}</td>
                    <td className="n b">{won(b.amount)}</td>
                    <td>
                      <StatusTag b={b} />
                    </td>
                    <td align="right">
                      <button className="btn sm" onClick={() => onOpen(b.id)}>
                        {b.left > 0 ? '입금 확인' : '보기'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card title="매장별 미수금">
        {!ar.length ? (
          <Empty>미수금이 없어요</Empty>
        ) : (
          <table>
            <tbody>
              {ar.map((r) => (
                <tr key={r.storeId}>
                  <td>
                    {r.name} <span className="xs mut">{r.count}건</span>
                  </td>
                  <td className="n b red">
                    {won(r.amount)}
                    {r.overdue > 0 && <div className="xs">연체 {won(r.overdue)}</div>}
                  </td>
                </tr>
              ))}
              <tr>
                <td className="b">합계</td>
                <td className="n b">{won(ar.reduce((a, r) => a + r.amount, 0))}</td>
              </tr>
            </tbody>
          </table>
        )}
        <div className="xs mut" style={{ marginTop: 8 }}>
          입금 확인은 은행 내역을 보고 직접 눌러 주세요. 기한이 지나면 연체로 바뀌어요.
        </div>
      </Card>
    </div>
  );
}

// ───────── 세금계산서

interface TaxRow {
  no: string;
  issuedAt: string;
  storeName: string;
  bizNo: string;
  bizName: string;
  bizOwner: string;
  bizAddress: string;
  bizType: string;
  bizItem: string;
  taxEmail: string;
  item: string;
  supply: number;
  vat: number;
  total: number;
  excluded: number;
}

function TaxTab() {
  const [ym, setYm] = useState(kstToday().slice(0, 7));
  const [d, setD] = useState<{ hqBizNo: string | null; rows: TaxRow[] } | null>(null);
  useEffect(() => {
    setD(null);
    api<{ hqBizNo: string | null; rows: TaxRow[] }>(`billing/tax?period=${ym}`)
      .then(setD)
      .catch((e: Error) => toast(e.message));
  }, [ym]);
  const missing = d?.rows.filter((r) => !r.bizNo).length ?? 0;
  const download = () => {
    if (!d?.rows.length) return;
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const head = ['작성일자', '공급받는자 등록번호', '상호', '대표자', '사업장 주소', '업태', '종목', '이메일', '품목', '공급가액', '세액', '합계', '청구번호'];
    const lines = d.rows.map((r) =>
      [r.issuedAt, r.bizNo, r.bizName || r.storeName, r.bizOwner, r.bizAddress, r.bizType, r.bizItem, r.taxEmail, r.item, r.supply, r.vat, r.total, r.no].map(esc).join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `세금계산서_${ym}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <>
      <div className="row wrap">
        <MonthNav ym={ym} setYm={setYm} title={`발행 청구서 ${d?.rows.length ?? 0}건`} />
        <span className="grow" />
        <button className="btn pri sm" onClick={download} disabled={!d?.rows.length}>
          세금계산서용 엑셀(CSV) 내려받기
        </button>
      </div>
      {missing > 0 && <div className="note yel">사업자등록번호가 없는 매장이 {missing}곳 있어요. 매장 메뉴 → 정보 → 사업자 정보에 넣으면 CSV에 같이 들어가요.</div>}
      <Card>
        {!d ? (
          <SkTable rows={6} cols={6} title={false} card={false} />
        ) : !d.rows.length ? (
          <Empty>이 달 발행한 청구서가 없어요</Empty>
        ) : (
          <div className="tw">
            <table>
              <thead>
                <tr>
                  <th align="left">작성일</th>
                  <th align="left">공급받는 자</th>
                  <th align="left">품목</th>
                  <th className="n">공급가액</th>
                  <th className="n">세액</th>
                  <th className="n">합계</th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.no}>
                    <td className="xs">{r.issuedAt}</td>
                    <td>
                      {r.bizName || r.storeName}
                      <div className={`xs ${r.bizNo ? 'mut' : 'yel'}`}>{r.bizNo || '사업자번호 없음'}</div>
                    </td>
                    <td>
                      {r.item}
                      {r.excluded > 0 && <div className="xs mut">보증금 {won(r.excluded)} 제외</div>}
                    </td>
                    <td className="n">{won(r.supply)}</td>
                    <td className="n">{won(r.vat)}</td>
                    <td className="n b">{won(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="note">
        CSV는 홈택스 · 회계 프로그램에 옮기기 쉽게 만들어요. 실제 세금계산서 발행은 홈택스에서 직접 해 주세요. 계약이행보증금은 세금계산서 대상이 아니라 빠져요.
        {d?.hqBizNo ? ` 공급자(본사) 등록번호: ${d.hqBizNo}` : ' 본사 사업자등록번호는 회계 설정에 넣어 두세요.'}
      </div>
    </>
  );
}

// ───────── 설정

function SettingsTab({ canWrite, onSaved }: { canWrite: boolean; onSaved: () => void }) {
  const [s, setS] = useState<Settings | null>(null);
  useEffect(() => {
    api<Settings>('billing/settings')
      .then(setS)
      .catch((e: Error) => toast(e.message));
  }, []);
  if (!s)
    return <SkForm fields={6} label="청구 설정을 불러오는 중" />;
  const save = async () => {
    try {
      setS(await api<Settings>('billing/settings', { method: 'PUT', body: s }));
      toast('저장했어요');
      onSaved();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const fee = (k: 'join' | 'edu' | 'deposit', label: string) => (
    <div>
      <label>{label}</label>
      <input
        inputMode="numeric"
        readOnly={!canWrite}
        value={s.openFees[k]}
        onChange={(e) => setS({ ...s, openFees: { ...s.openFees, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 } })}
      />
    </div>
  );
  return (
    <Card title="회계 설정">
      <div className="col" style={{ gap: 10, maxWidth: 720 }}>
        <div>
          <label>입금 계좌 (청구서 · 점주 앱에 보여요)</label>
          <input value={s.bank ?? ''} readOnly={!canWrite} placeholder="예: 농협 000-0000-0000-00 / 주식회사 푸름에프엔비" onChange={(e) => setS({ ...s, bank: e.target.value })} />
        </div>
        <div className="grid g3">
          <div>
            <label>본사 사업자등록번호</label>
            <input value={s.hqBizNo ?? ''} readOnly={!canWrite} placeholder="644-86-01384" onChange={(e) => setS({ ...s, hqBizNo: e.target.value })} />
          </div>
          <div>
            <label>로열티 납부일 (다음 달)</label>
            <input type="number" min={1} max={28} readOnly={!canWrite} value={s.royaltyDueDay} onChange={(e) => setS({ ...s, royaltyDueDay: Number(e.target.value) || 5 })} />
          </div>
          <div>
            <label>물류비 납부일 (다음 달)</label>
            <input type="number" min={1} max={28} readOnly={!canWrite} value={s.supplyDueDay} onChange={(e) => setS({ ...s, supplyDueDay: Number(e.target.value) || 10 })} />
          </div>
        </div>
        <div className="grid g3">
          {fee('join', '가맹 가입비 기본값 (원)')}
          {fee('edu', '교육비 기본값 (원)')}
          {fee('deposit', '계약이행보증금 기본값 (원)')}
        </div>
        {canWrite && (
          <div className="row">
            <button className="btn pri" onClick={save}>
              저장
            </button>
          </div>
        )}
      </div>
    </Card>
  );
}

// ───────── 청구서 보기 · 입금 확인

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** 청구서 인쇄: 새 창에 A4 청구서를 그리고 인쇄 창을 연다 (인쇄 창에서 'PDF로 저장'하면 PDF) */
function printBill(b: Bill, bank: string | null) {
  const w = window.open('', '_blank');
  if (!w) return toast('새 창이 막혔어요. 팝업을 허용하거나 PC 에서 해 주세요');
  const d = b.doc;
  const rows = b.items
    .map((i) => `<tr><td>${esc(i.name)}${i.taxable ? '' : ' <small>(세금계산서 제외)</small>'}</td><td class="n">${esc(won(i.amount))}</td></tr>`)
    .join('');
  const paid = b.payments.reduce((a, p) => a + p.amount, 0);
  w.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(`${b.kindName} 청구서 ${b.no}`)}</title>
<style>
@page{size:A4;margin:18mm}
body{font-family:-apple-system,'Apple SD Gothic Neo','Malgun Gothic',sans-serif;color:#111;font-size:13px;margin:0}
h1{font-size:26px;letter-spacing:8px;text-align:center;margin:0 0 6px}
.no{text-align:center;color:#666;margin-bottom:22px}
.two{display:flex;gap:16px;margin-bottom:18px}
.two>div{flex:1;border:1px solid #bbb;padding:10px 12px}
.two b{display:block;margin-bottom:6px;font-size:12px;color:#666}
table{width:100%;border-collapse:collapse}
td,th{border-bottom:1px solid #ddd;padding:8px 6px;text-align:left}
th{background:#f4f4f4;font-size:12px}
.n{text-align:right;white-space:nowrap}
.tot td{font-weight:700;border-top:2px solid #111;font-size:15px}
.meta{margin:16px 0;line-height:1.9}
.foot{margin-top:40px;text-align:right;font-size:15px}
@media print{.bar{display:none}}
.bar{padding:10px;text-align:right;background:#f4f4f4;margin-bottom:16px}
</style></head><body>
<div class="bar"><button onclick="print()">인쇄 · PDF 저장</button></div>
<h1>청 구 서</h1>
<div class="no">${esc(b.kindName)} · 청구번호 ${esc(b.no)} · ${esc(b.period)}</div>
<div class="two">
<div><b>받는 곳</b>${esc(d?.bizName || b.storeName)} 귀하<br>${d?.bizNo ? `사업자등록번호 ${esc(d.bizNo)}<br>` : ''}${d?.bizOwner || b.ownerName ? `대표 ${esc(d?.bizOwner || b.ownerName)}<br>` : ''}${d?.bizAddress ? esc(d.bizAddress) : ''}</div>
<div><b>보내는 곳</b>안성깍두기 본사<br>${d?.hqBizNo ? `사업자등록번호 ${esc(d.hqBizNo)}<br>` : ''}발행일 ${esc(b.issuedAt ?? '')}</div>
</div>
<table><thead><tr><th>항목</th><th class="n">금액</th></tr></thead><tbody>${rows}
<tr class="tot"><td>합계 (부가세 포함)</td><td class="n">${esc(won(b.amount))}</td></tr>
${paid ? `<tr><td>입금</td><td class="n">−${esc(won(paid))}</td></tr><tr class="tot"><td>남은 금액</td><td class="n">${esc(won(b.left))}</td></tr>` : ''}
</tbody></table>
<div class="meta">납부 기한: <b>${esc(b.dueAt ?? '')}</b><br>입금 계좌: <b>${esc(d?.bank || bank || '본사에 문의')}</b>${b.memo ? `<br>메모: ${esc(b.memo)}` : ''}</div>
<div class="foot">위 금액을 청구합니다.<br><br><b>안성깍두기 본사</b></div>
<script>setTimeout(function(){print()},300)</script>
</body></html>`);
  w.document.close();
}

interface TabProps {
  canWrite: boolean;
  tick: number;
  onChanged: () => void;
  onOpen: (id: string) => void;
}

function BillModal({ id, canWrite, bank, onClose, onChanged }: { id: string; canWrite: boolean; bank: string | null; onClose: () => void; onChanged: () => void }) {
  const [b, setB] = useState<Bill | null>(null);
  const [pay, setPay] = useState({ paidAt: kstToday(), amount: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Bill>(`billing/bills/${id}`)
      .then(setB)
      .catch((e: Error) => toast(e.message));
  }, [id]);
  const run = async (fn: () => Promise<Bill>, msg: string) => {
    setBusy(true);
    try {
      setB(await fn());
      toast(msg);
      onChanged();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (!b) return null;
  const text = `[안성깍두기] ${b.storeName} ${b.kindName} 청구 안내

${b.ownerName ? `${b.ownerName} 점주님, ` : ''}${b.kindName} 청구서를 보내드립니다.

■ 청구번호: ${b.no}
■ 청구 내용: ${b.kind === 'SUPPLY' ? `${b.period} 발주 ${b.items.length}건` : b.items.map((i) => i.name).join(', ')}
■ 청구 금액: ${won(b.amount)} (부가세 포함)
■ 납부 기한: ${b.dueAt ?? ''}
■ 입금 계좌: ${b.doc?.bank || bank || '(본사에 문의)'}`;
  const phone = (b.doc?.ownerPhone ?? '').replace(/[^\d]/g, '');
  const email = b.doc?.ownerEmail ?? '';
  const subject = `[안성깍두기] ${b.storeName} ${b.kindName} 청구서 (${b.period})`;

  return (
    <Modal
      title={
        <>
          {b.kindName} 청구서 <span className="xs mut">{b.no}</span>
        </>
      }
      onClose={onClose}
      footer={
        <>
          {canWrite && b.status !== 'CANCELED' && b.payments.length === 0 && (
            <button className="btn ghost red" disabled={busy} onClick={() => confirm('이 청구서를 취소할까요? 기록은 남고 미수금에서 빠져요.') && void run(() => api(`billing/bills/${b.id}/cancel`, { method: 'POST' }), '취소했어요')}>
              청구 취소
            </button>
          )}
          {canWrite && b.payments.length > 0 && (
            <button className="btn ghost" disabled={busy} onClick={() => confirm('입금 기록을 지우고 청구 상태로 되돌릴까요?') && void run(() => api(`billing/bills/${b.id}/unpay`, { method: 'POST' }), '되돌렸어요')}>
              입금 확인 되돌리기
            </button>
          )}
          <span className="grow" />
          <button className="btn" onClick={() => printBill(b, bank)}>
            인쇄 · PDF
          </button>
          <button
            className="btn"
            onClick={() =>
              void navigator.clipboard.writeText(text).then(
                () => toast('안내 문구를 복사했어요'),
                () => toast('복사하지 못했어요'),
              )
            }
          >
            안내 문구 복사
          </button>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
        </>
      }
    >
      <div className="row wrap" style={{ gap: 8 }}>
        <b>{b.storeName}</b>
        <span className="mut sm">
          {b.period} · 발행 {b.issuedAt} · 기한 {b.dueAt}
        </span>
        <span className="grow" />
        <StatusTag b={b} />
      </div>
      <table style={{ marginTop: 10 }}>
        <tbody>
          {b.items.map((i, k) => (
            <tr key={k}>
              <td className="sm">
                {i.name}
                {!i.taxable && <span className="xs mut"> (세금계산서 제외)</span>}
              </td>
              <td className="n">{won(i.amount)}</td>
            </tr>
          ))}
          <tr>
            <td className="b">합계 (부가세 포함)</td>
            <td className="n b">{won(b.amount)}</td>
          </tr>
          {b.payments.map((p, k) => (
            <tr key={`p${k}`}>
              <td className="sm grn">
                입금 {p.paidAt}
                {p.memo ? ` · ${p.memo}` : ''}
              </td>
              <td className="n grn">−{won(p.amount)}</td>
            </tr>
          ))}
          {b.status !== 'CANCELED' && (
            <tr>
              <td className="b">남은 금액</td>
              <td className={`n b ${b.left > 0 ? 'red' : ''}`}>{won(b.left)}</td>
            </tr>
          )}
        </tbody>
      </table>
      {canWrite && b.left > 0 && b.status !== 'CANCELED' && (
        <div className="note" style={{ marginTop: 12 }}>
          <b>입금 확인</b>
          <div className="row wrap" style={{ marginTop: 8, gap: 8 }}>
            <input type="date" style={{ width: 160 }} value={pay.paidAt} onChange={(e) => setPay({ ...pay, paidAt: e.target.value })} />
            <input
              inputMode="numeric"
              style={{ width: 160, textAlign: 'right' }}
              placeholder={`${b.left.toLocaleString('ko-KR')} (전액)`}
              value={pay.amount}
              onChange={(e) => setPay({ ...pay, amount: e.target.value.replace(/\D/g, '') })}
            />
            <button
              className="btn pri sm"
              disabled={busy}
              onClick={() =>
                void run(
                  () => api(`billing/bills/${b.id}/pay`, { body: { paidAt: pay.paidAt, amount: pay.amount ? Number(pay.amount) : undefined } }),
                  '입금 확인했어요',
                )
              }
            >
              입금 확인
            </button>
          </div>
          <div className="xs mut" style={{ marginTop: 4 }}>
            금액을 비우면 남은 금액 전부로 처리해요. 일부만 들어왔으면 받은 금액을 넣어 주세요.
          </div>
        </div>
      )}
      {b.status !== 'CANCELED' && (
        <div className="note" style={{ marginTop: 12 }}>
          <b>점주에게 보내기</b>
          <div className="row wrap" style={{ marginTop: 8, gap: 8 }}>
            {canWrite && (
              <button
                className="btn sm pri"
                disabled={busy || !b.ownerAccounts}
                onClick={() =>
                  confirm(`${b.storeName} 점주 앱으로 이 청구서 알림을 보낼까요?`) &&
                  void run(() => api(`billing/bills/${b.id}/send`, { method: 'POST' }), '점주 앱으로 보냈어요')
                }
              >
                점주 앱 알림
              </button>
            )}
            <a className="btn sm" style={{ opacity: phone ? 1 : 0.5 }} href={phone ? `sms:${phone}?&body=${encodeURIComponent(text)}` : undefined} onClick={(e) => !phone && (e.preventDefault(), toast('매장 정보에 점주 휴대폰 번호가 없어요'))}>
              문자
            </a>
            <a
              className="btn sm"
              style={{ opacity: email ? 1 : 0.5 }}
              href={email ? `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}` : undefined}
              onClick={(e) => !email && (e.preventDefault(), toast('매장 정보에 점주 이메일이 없어요'))}
            >
              메일
            </a>
          </div>
          <div className="xs mut" style={{ marginTop: 4 }}>
            {b.ownerAccounts ? `점주 앱 계정 ${b.ownerAccounts}개로 알림 · 푸시가 가요(발행할 때도 한 번 갔어요).` : '이 매장에 연결된 점주 앱 계정이 없어요.'} 문자 · 메일은 휴대폰 · PC 의 문자 · 메일 앱이 이 문구로 열려요. PDF 를 붙이려면 [인쇄 · PDF]에서 PDF 로 저장해 첨부해 주세요.
            {b.sentAt?.length ? ` 점주 앱으로 다시 보낸 기록: ${b.sentAt.map((t) => t.slice(0, 10)).join(', ')}` : ''}
          </div>
        </div>
      )}
      <label style={{ marginTop: 12 }}>점주에게 보낼 안내 문구</label>
      <textarea rows={8} readOnly value={text} style={{ fontSize: 12.5 }} />
    </Modal>
  );
}
