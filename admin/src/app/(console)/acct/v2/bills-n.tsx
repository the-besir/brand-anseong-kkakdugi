'use client';

import './bills-n.css';
import { useEffect, useState, type ReactNode } from 'react';
import { Icon, TbPanel, TbSelect, TbStepper, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { addYm, fmt, kstToday, sumOf, ymLabel, ymNow } from '../shared';
import type { AcctCtx } from './acct-n';
import { AcctDialog, AcctErr, AcctSk, digits, manW, mLabel, wonS, Won } from './acct-kit';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 청구 세 탭 2차: 로열티 청구 · 물류비 청구 · 오픈비 청구.
 * "이 달에 얼마를 청구했고, 얼마 받았고, 아직 안 만든 청구서가 몇 장인가"를 먼저 보여 주고 목록은 그 아래.
 *   로열티 · 물류비: ① 윗부분 왼쪽 = 청구액 · 상태 막대 · 발행 · 받은 돈 · 받을 돈
 *                    윗부분 오른쪽 = 청구서를 안 만든 곳 + 한 번에 만들기 (확인 줄로 한 번 더 묻는다)
 *                   ② 매장별 청구 표 (매장마다 청구서 만들기 · 청구서 보기)
 *   오픈비: ① 지금까지 오픈비 청구 · 받은 돈 · 받을 돈 + 오픈 준비 매장 중 청구서가 없는 곳 → 만들기 창
 *           ② 오픈비 청구 내역
 * API · 보내는 값은 옛 RoyaltyTab · SupplyTab · OpenTab 과 같다. 옛 confirm() 은 확인 줄로 바꿨다.
 * ===================================================================== */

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
  kind: string;
  storeId: string;
  storeName: string;
}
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
interface Store {
  id: string;
  name: string;
  type: string;
  status: string;
}
type Fees = { join: number; edu: number; deposit: number };

const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8, 10))}일` : '');
const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/* ---------- 상태: 막대 · 이름표가 같은 이름과 색을 쓴다 ---------- */
type Grp = 'late' | 'wait' | 'none' | 'paid' | 'off';
const G_NAME: Record<Grp, string> = { late: '연체', wait: '입금 전', none: '청구 전', paid: '입금 완료', off: '청구 안 함' };
const G_LV: Record<Grp, string> = { late: 'is-risk', wait: 'is-warn', none: '', paid: 'is-ok', off: 'tb-acct-lv-prep' };
const G_ORDER: Grp[] = ['late', 'wait', 'none', 'paid', 'off'];
/** 취소된 청구서는 '청구 안 함'. 청구서가 없고 청구할 돈도 없으면 같은 칸 */
const grpOf = (b: BillBrief | null, amount: number | null): Grp => {
  if (b && b.status !== 'CANCELED') return b.status === 'PAID' ? 'paid' : b.status === 'OVERDUE' ? 'late' : 'wait';
  if (b) return 'off';
  return amount ? 'none' : 'off';
};
/** 살아 있는 청구서 (취소 뺀 것) */
const liveOf = <B extends BillBrief>(bs: (B | null)[]) => bs.filter((b): b is B => !!b && b.status !== 'CANCELED');

/** 청구서 하나의 상태 이름표 (옛 StatusTag 와 같은 갈래, 글만 쉽게) */
function BillLv({ b, amount }: { b: BillBrief | null; amount: number | null }) {
  if (!b) return amount ? <span className="tb-lv">청구 전</span> : <span className="tb-lv">청구할 돈 없음</span>;
  if (b.status === 'PAID') return <span className="tb-lv is-ok">입금 완료</span>;
  if (b.status === 'CANCELED') return <span className="tb-lv">취소</span>;
  if (b.status === 'PARTIAL') return <span className="tb-lv is-warn">일부 입금 · {wonS(b.amount - b.paid)} 남음</span>;
  if (b.status === 'OVERDUE') return <span className="tb-lv is-risk">연체 · {md(b.dueAt)} 지남</span>;
  return <span className="tb-lv is-warn">{b.dueAt ? `입금 전 · ${md(b.dueAt)}까지` : '입금 전'}</span>;
}

/** 상태 막대 + 범례 */
function LvBar({ gs, unit }: { gs: Grp[]; unit: string }) {
  const cnt = Object.fromEntries(G_ORDER.map((g) => [g, gs.filter((x) => x === g).length])) as Record<Grp, number>;
  if (!gs.length) return null;
  return (
    <>
      <div className="tb-lvbar" role="img" aria-label={G_ORDER.filter((g) => cnt[g]).map((g) => `${G_NAME[g]} ${cnt[g]}${unit}`).join(', ')}>
        {G_ORDER.map((g) => (cnt[g] ? <i key={g} className={G_LV[g]} style={{ flexGrow: cnt[g] }} /> : null))}
      </div>
      <p className="tb-lvbar-l">
        {G_ORDER.filter((g) => cnt[g]).map((g) => (
          <span key={g}>
            <i className={G_LV[g]} />
            {G_NAME[g]} {cnt[g]}
          </span>
        ))}
      </p>
    </>
  );
}

/** 받은 돈 · 받을 돈 (취소 뺀 청구서 기준) */
function moneyOf<B extends BillBrief>(bs: (B | null)[]) {
  const live = liveOf(bs);
  const open = live.filter((b) => b.status !== 'PAID');
  return {
    live,
    open,
    late: open.filter((b) => b.status === 'OVERDUE'),
    paidAll: live.filter((b) => b.status === 'PAID').length,
    paid: sumOf(live.map((b) => b.paid)),
    left: sumOf(open.map((b) => b.amount - b.paid)),
  };
}

/* ---------- 확인 줄: 옛 confirm() 대신. 버튼 줄 자리에 질문 · 취소 · 실행 ---------- */
function Confirm({ text, go, onGo, onBack, busy }: { text: ReactNode; go: string; onGo: () => void; onBack: () => void; busy: boolean }) {
  return (
    <div className="tb-acctb-ask" role="alert" onKeyDown={(e) => e.key === 'Escape' && !busy && onBack()}>
      <p>{text}</p>
      <div className="tb-acctb-ask-b">
        <button type="button" className="tb-btn" onClick={onBack} disabled={busy}>
          취소
        </button>
        <button type="button" className="tb-btn tb-btn-pri" onClick={onGo} disabled={busy} autoFocus>
          {busy ? '만드는 중…' : go}
        </button>
      </div>
    </div>
  );
}

/* ---------- 로열티 · 물류비가 같이 쓰는 것: 달 고르기 · 불러오기 · 청구서 만들기 ---------- */
function useMonthBills<R>(path: 'royalty' | 'supply', tick: number) {
  const base = addYm(ymNow(), -1);
  const [ym, setYm] = useState(base);
  // ym = 이 데이터가 어느 달분인지. 달을 넘기는 동안 옛 달 숫자에 새 달 이름이 붙지 않게 한다
  const [d, setD] = useState<{ ym: string; due: string; rows: R[] } | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let dead = false;
    setErr('');
    api<{ due: string; rows: R[] }>(`billing/${path}?period=${ym}`)
      .then((r) => !dead && setD({ ym, due: r.due, rows: r.rows }))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [path, ym, tick, again]);
  return { base, ym, setYm, d, err, retry: () => setAgain((x) => x + 1) };
}

function useIssue(changed: () => void) {
  // 'all' = 한 번에 만들기, 매장 id = 그 매장 하나
  const [busy, setBusy] = useState<string | null>(null);
  const issue = async (kind: 'ROYALTY' | 'SUPPLY', period: string, storeId?: string) => {
    setBusy(storeId ?? 'all');
    try {
      const r = await api<{ made: string[] }>('billing/issue', { body: { kind, period, storeId } });
      toast(r.made.length ? `청구서 ${r.made.length}건을 만들었어요` : '새로 만들 청구서가 없어요');
      changed();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return { busy, issue };
}

/** 달 넘기기 (옛 화면은 다음 달로도 넘어갔다. 그대로 둔다) */
function MonthCtl({ ym, base, setYm }: { ym: string; base: string; setYm: (v: string) => void }) {
  return (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" onPrev={() => setYm(addYm(ym, -1))} onNext={() => setYm(addYm(ym, 1))}>
        {ymLabel(ym)}분
      </TbStepper>
      {ym !== base ? (
        <button type="button" className="tb-btn" onClick={() => setYm(base)}>
          지난달분
        </button>
      ) : null}
    </div>
  );
}

interface Pend {
  id: string;
  name: string;
  amount: number;
}
/** 청구서가 있고 아직 다 못 받은 매장 */
const waitOf = (rows: { name: string; bill: BillBrief | null }[]) =>
  rows.flatMap((r) => (r.bill && r.bill.status !== 'PAID' && r.bill.status !== 'CANCELED' && r.bill.status !== 'DRAFT' ? [{ name: r.name, bill: r.bill }] : []));
/** 윗부분 오른쪽: 청구서를 안 만든 곳과 한 번에 만들기. 다 만들었으면 입금을 기다리는 곳 */
function IssueSide({
  what,
  sym,
  pend,
  m,
  c,
  busy,
  onAll,
  wait,
}: {
  what: string;
  sym: string;
  pend: Pend[];
  /** 청구서는 있는데 아직 다 못 받은 곳 (다 만들었을 때 오른쪽 칸이 비지 않게, 2026-12-19 확인 때 더함) */
  wait: { name: string; bill: BillBrief }[];
  m: ReturnType<typeof moneyOf<BillBrief>>;
  c: AcctCtx;
  busy: string | null;
  onAll: () => Promise<void>;
}) {
  const [ask, setAsk] = useState(false);
  const tot = sumOf(pend.map((p) => p.amount));
  const run = async () => {
    await onAll();
    setAsk(false);
  };
  return (
    <div className="tb-acctb-side">
      <header className="tb-sec-h">
        <h2>{pend.length ? `청구서를 안 만든 곳 ${pend.length}곳` : m.open.length ? `입금을 기다리는 곳 ${m.open.length}곳` : '할 일이 없어요'}</h2>
        <p>{pend.length ? `합계 ${manW(tot)}` : m.open.length ? `받을 돈 ${manW(m.left)}` : ''}</p>
      </header>
      {pend.length ? (
        <ul className="tb-acctb-pend" aria-label={`청구서를 안 만든 곳 ${pend.length}곳`}>
          {pend.map((p) => (
            <li key={p.id}>
              <span className="tb-acctb-pend-n">{storeShort(p.name)}</span>
              <span className="tb-acctb-pend-v">{manW(p.amount)}</span>
            </li>
          ))}
        </ul>
      ) : wait.length ? (
        <>
          <p className="tb-acctb-msg is-s">
            {`${mLabel(sym)}분 ${what} 청구서는 다 만들었어요. 누르면 청구서가 열려요.`}
          </p>
          <ul className="tb-acctb-pend is-wait" aria-label={`입금을 기다리는 곳 ${wait.length}곳`}>
            {[...wait]
              .sort((a, b) => Number(b.bill.status === 'OVERDUE') - Number(a.bill.status === 'OVERDUE') || b.bill.amount - b.bill.paid - (a.bill.amount - a.bill.paid))
              .map((w) => (
                <li key={w.bill.id}>
                  <button type="button" onClick={() => c.openBill(w.bill.id)}>
                    <span className="tb-acctb-pend-n">{storeShort(w.name)}</span>
                    <BillLv b={w.bill} amount={w.bill.amount} />
                    <span className={`tb-acctb-pend-v ${w.bill.status === 'OVERDUE' ? 'is-late' : ''}`}>{manW(w.bill.amount - w.bill.paid)}</span>
                  </button>
                </li>
              ))}
          </ul>
        </>
      ) : (
        <p className="tb-acctb-msg">
          {m.open.length
            ? `${mLabel(sym)}분 ${what} 청구서는 다 만들었어요.${m.late.length ? ` 기한이 지난 곳이 ${m.late.length}곳 있어요.` : ''}`
            : m.live.length
              ? `${mLabel(sym)}분 ${what}는 다 받았어요.`
              : `${mLabel(sym)}분은 청구할 ${what}가 없어요.`}
        </p>
      )}
      <div className="tb-acctb-do">
        {ask ? (
          <Confirm
            text={`${ymLabel(sym)}분 ${what} 청구서 ${pend.length}장을 한 번에 만들까요? 점주 앱에 바로 보여요.`}
            go="네, 만들게요"
            onGo={() => void run()}
            onBack={() => setAsk(false)}
            busy={busy === 'all'}
          />
        ) : pend.length ? (
          c.canWrite ? (
            <>
              <button type="button" className="tb-btn tb-btn-pri" disabled={!!busy} onClick={() => setAsk(true)}>
                {pend.length}곳 청구서 한 번에 만들기
              </button>
              <p>점주 앱 정산 탭에 바로 보이고 알림이 가요</p>
            </>
          ) : (
            <p>회계 수정 권한이 있어야 청구서를 만들 수 있어요</p>
          )
        ) : m.open.length ? (
          <button type="button" className="tb-btn" onClick={() => c.go('ar')}>
            미수 · 입금 보기
            <Icon name="chevR" size={16} />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** 표 맨 오른쪽 칸: 청구서가 있으면 보기, 없으면 (권한 · 금액이 있을 때) 그 매장만 만들기 */
function RowAct({ id, b, can, busy, label, onOpen, onMake }: { id: string; b: BillBrief | null; can: boolean; busy: string | null; label: string; onOpen: (id: string) => void; onMake: () => void }) {
  if (b)
    return (
      <button type="button" className="tb-btn tb-btn-text" onClick={() => onOpen(b.id)} aria-label={`${label} 청구서 보기`}>
        청구서 보기
        <Icon name="chevR" size={16} />
      </button>
    );
  if (!can) return null;
  return (
    <button type="button" className="tb-btn is-s" disabled={!!busy} onClick={onMake} aria-label={`${label} 청구서 만들기`}>
      {busy === id ? '만드는 중…' : '청구서 만들기'}
    </button>
  );
}

function Shell({ ym, base, setYm, err, retry, what, busy, children }: { ym: string; base: string; setYm: (v: string) => void; err: string; retry: () => void; what: string; busy?: boolean; children?: ReactNode }) {
  return (
    <div className={`tb-stack tb-acct-n tb-acctb ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
      <MonthCtl ym={ym} base={base} setYm={setYm} />
      {err ? <AcctErr what={what} msg={err} retry={retry} /> : (children ?? <AcctSk label={`${what}을 불러오는 중`} />)}
    </div>
  );
}

/* =====================================================================
 * 로열티 청구
 * ===================================================================== */
export function RoyBillN({ c }: { c: AcctCtx }) {
  const { base, ym, setYm, d, err, retry } = useMonthBills<RoyRow>('royalty', c.tick);
  const { busy, issue } = useIssue(c.changed);
  if (err || !d) return <Shell ym={ym} base={base} setYm={setYm} err={err} retry={retry} what="로열티 청구 내역" />;

  const sym = d.ym;
  const live = sym === ymNow();
  const rows = d.rows;
  const total = sumOf(rows.map((r) => r.amount ?? 0));
  const need = rows.filter((r) => r.amount).length;
  const m = moneyOf(rows.map((r) => r.bill));
  // 옛 화면과 같은 기준: 청구서가 없고 청구액이 있는 곳
  const pend = rows.filter((r) => !r.bill && r.amount).map((r) => ({ id: r.storeId, name: r.name, amount: r.amount ?? 0 }));
  const make = (r: RoyRow) => void issue('ROYALTY', sym, r.storeId);

  return (
    <Shell ym={ym} base={base} setYm={setYm} err="" retry={retry} what="로열티 청구 내역" busy={sym !== ym}>
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">
            {mLabel(sym)}분 로열티 청구
            {live ? <TbTag tone="accent">진행 중</TbTag> : null}
          </p>
          <p className="tb-hero-v">
            <Won v={total / 1e4} />
          </p>
          <p className="tb-hero-d">
            <span>
              {need}곳 · 납부 기한 {md(d.due)} · 부가세 포함
            </span>
          </p>
          <LvBar gs={rows.map((r) => grpOf(r.bill, r.amount))} unit="곳" />
          <dl className="tb-kv">
            <div>
              <dt>청구서 발행</dt>
              <dd>
                {m.live.length} / {need}곳
              </dd>
            </div>
            <div>
              <dt>받은 돈</dt>
              <dd>
                <span>다 받음 {m.paidAll}곳</span>
                {manW(m.paid)}
              </dd>
            </div>
            <div>
              <dt>받을 돈</dt>
              <dd className={m.late.length ? 'tb-down' : ''}>
                <span>{m.late.length ? `연체 ${m.late.length}곳 포함` : `${m.open.length}곳`}</span>
                {manW(m.left)}
              </dd>
            </div>
            <div>
              <dt>매출 합계</dt>
              <dd>{manW(sumOf(rows.map((r) => r.sales ?? 0)))}</dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <IssueSide key={sym} what="로열티" sym={sym} pend={pend} m={m} c={c} busy={busy} onAll={() => issue('ROYALTY', sym)} wait={waitOf(rows)} />
        </div>
      </TbPanel>
      <TbPanel title="가맹점별 로열티 청구" note={`${ymLabel(sym)}분 · 청구액은 부가세 포함`}>
        {!rows.length ? (
          <p className="tb-empty">가맹점이 없어요</p>
        ) : (
          <div className="tb-tw">
            <table className="tb-table tb-acctb-tb">
              <thead>
                <tr>
                  <th className="l">가맹점</th>
                  <th>매출</th>
                  <th>요율</th>
                  <th>청구액</th>
                  <th className="l">상태</th>
                  <th>
                    <span className="tb-sr">청구서</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.storeId}>
                    <td className="l">
                      <span className="tb-acctb-nm">{storeShort(r.name)}</span>
                      <span className="tb-acctb-sub">{r.ownerName ? `점주 ${r.ownerName}` : '점주 정보 없음'}</span>
                    </td>
                    <td data-l="매출">
                      {r.sales == null ? <span className="tb-acctb-off">매출 없음</span> : wonS(r.sales)}
                      {r.salesSource === 'daily' ? <span className="tb-acctb-sub">일매출 합계</span> : null}
                    </td>
                    <td data-l="요율">{r.royaltyType === 'RATE' ? `${r.royaltyValue}%` : r.royaltyType === 'FIXED' ? '정액' : '없음'}</td>
                    <td className="b">{r.amount == null ? '—' : wonS(r.amount)}</td>
                    <td className="l">
                      <BillLv b={r.bill} amount={r.amount} />
                    </td>
                    <td>
                      <RowAct id={r.storeId} b={r.bill} can={c.canWrite && !!r.amount} busy={busy} label={storeShort(r.name)} onOpen={c.openBill} onMake={() => make(r)} />
                    </td>
                  </tr>
                ))}
                <tr className="tot">
                  <td className="l">합계</td>
                  <td data-l="매출">{wonS(sumOf(rows.map((r) => r.sales ?? 0)))}</td>
                  <td />
                  <td className="b">{wonS(total)}</td>
                  <td className="l tb-acctb-sub-c">
                    발행 {rows.filter((r) => r.bill).length} · 입금 {rows.filter((r) => r.bill?.status === 'PAID').length}
                  </td>
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </TbPanel>
      <p className="tb-foot">
        청구액은 가맹점 월 매출 × 계약 요율(지금 2.2%, 부가세 포함)이고, 천 원 단위에서 반올림해요. 요율은 매장 정보에서 바꿔요. 청구서를 만들면 점주 앱 정산 탭에 바로 보이고 알림이 가요.
      </p>
    </Shell>
  );
}

/* =====================================================================
 * 물류비 청구
 * ===================================================================== */
export function LogiBillN({ c }: { c: AcctCtx }) {
  const { base, ym, setYm, d, err, retry } = useMonthBills<SupRow>('supply', c.tick);
  const { busy, issue } = useIssue(c.changed);
  if (err || !d) return <Shell ym={ym} base={base} setYm={setYm} err={err} retry={retry} what="물류비 청구 내역" />;

  const sym = d.ym;
  const live = sym === ymNow();
  const rows = d.rows;
  const total = sumOf(rows.map((r) => r.amount));
  const need = rows.filter((r) => r.amount > 0).length;
  const m = moneyOf(rows.map((r) => r.bill));
  const pend = rows.filter((r) => !r.bill && r.amount).map((r) => ({ id: r.storeId, name: r.name, amount: r.amount }));
  // 청구할 물류비도 청구서도 없는 매장은 막대에서 뺀다 (옛 표도 상태를 비워 뒀다)
  const shown = rows.filter((r) => r.amount > 0 || r.bill);
  const jO = sumOf(rows.map((r) => r.jetteOrders));
  const jA = sumOf(rows.map((r) => r.jetteAmount));

  return (
    <Shell ym={ym} base={base} setYm={setYm} err="" retry={retry} what="물류비 청구 내역" busy={sym !== ym}>
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">
            {mLabel(sym)}분 물류비 청구
            {live ? <TbTag tone="accent">진행 중</TbTag> : null}
          </p>
          <p className="tb-hero-v">
            <Won v={total / 1e4} />
          </p>
          <p className="tb-hero-d">
            <span>
              앱 발주 {fmt(sumOf(rows.map((r) => r.orders)))}건 · 납부 기한 {md(d.due)} · 부가세 포함
            </span>
          </p>
          <LvBar gs={shown.map((r) => grpOf(r.bill, r.amount))} unit="곳" />
          <dl className="tb-kv">
            <div>
              <dt>청구서 발행</dt>
              <dd>
                {m.live.length} / {need}곳
              </dd>
            </div>
            <div>
              <dt>받은 돈</dt>
              <dd>
                <span>다 받음 {m.paidAll}곳</span>
                {manW(m.paid)}
              </dd>
            </div>
            <div>
              <dt>받을 돈</dt>
              <dd className={m.late.length ? 'tb-down' : ''}>
                <span>{m.late.length ? `연체 ${m.late.length}곳 포함` : `${m.open.length}곳`}</span>
                {manW(m.left)}
              </dd>
            </div>
            <div>
              <dt>제때 발주 (청구 안 함)</dt>
              <dd>
                <span>{fmt(jO)}건</span>
                {manW(jA)}
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <IssueSide key={sym} what="물류비" sym={sym} pend={pend} m={m} c={c} busy={busy} onAll={() => issue('SUPPLY', sym)} wait={waitOf(rows)} />
        </div>
      </TbPanel>
      <TbPanel title="매장별 물류비 청구" note={`${ymLabel(sym)}분 · 청구할 물류비는 부가세 포함`}>
        {!rows.length ? (
          <p className="tb-empty">매장이 없어요</p>
        ) : (
          <div className="tb-tw">
            <table className="tb-table tb-acctb-tb">
              <thead>
                <tr>
                  <th className="l">매장</th>
                  <th>앱 발주</th>
                  <th>청구할 물류비</th>
                  <th>참고: 제때 발주</th>
                  <th className="l">상태</th>
                  <th>
                    <span className="tb-sr">청구서</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.storeId}>
                    <td className="l">
                      <span className="tb-acctb-nm">{storeShort(r.name)}</span>
                      <span className="tb-acctb-sub">{r.type === 'DIRECT' ? '직영' : '가맹'}</span>
                    </td>
                    <td data-l="앱 발주">{fmt(r.orders)}건</td>
                    <td className="b">{r.amount ? wonS(r.amount) : <span className="tb-acctb-off">—</span>}</td>
                    <td className="tb-acctb-sub-c" data-l="제때 발주">{r.jetteOrders ? `${fmt(r.jetteOrders)}건 · ${wonS(r.jetteAmount)}` : '—'}</td>
                    <td className="l">{r.amount > 0 || r.bill ? <BillLv b={r.bill} amount={r.amount} /> : null}</td>
                    <td>
                      <RowAct id={r.storeId} b={r.bill} can={c.canWrite && r.amount > 0} busy={busy} label={storeShort(r.name)} onOpen={c.openBill} onMake={() => void issue('SUPPLY', sym, r.storeId)} />
                    </td>
                  </tr>
                ))}
                <tr className="tot">
                  <td className="l">합계</td>
                  <td data-l="앱 발주">{fmt(sumOf(rows.map((r) => r.orders)))}건</td>
                  <td className="b">{wonS(total)}</td>
                  <td className="tb-acctb-sub-c" data-l="제때 발주">{wonS(jA)}</td>
                  <td />
                  <td />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </TbPanel>
      <p className="tb-foot">
        점주 앱으로 받은 발주(취소 · 반려 빼고)를 매장마다 합쳐 한 번에 청구해요. 제때 발주는 제때에서 따로 정산하니 청구에 넣지 않고 참고로만 보여요. 앱 발주도 제때로 넘겨 정산한다면 이 탭은 쓰지 않아도 돼요. 직영점은 내부 정산용이에요.
      </p>
    </Shell>
  );
}

/* =====================================================================
 * 오픈비 청구
 * ===================================================================== */
type OpenForm = {
  storeId: string;
  join: string;
  edu: string;
  deposit: string;
  use: { join: boolean; edu: boolean; deposit: boolean };
  xName: string;
  xAmt: string;
  due: string;
};
const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
/** 입력칸에 보일 때만 쉼표를 넣는다 (저장은 숫자만) */
const comma = (v: string) => (v ? Number(v).toLocaleString('ko-KR') : '');
/** 보낼 항목: 옛 OpenTab 과 같은 이름 · 금액 · 과세 여부 (보증금만 세금계산서 제외) */
const itemsOf = (f: OpenForm) =>
  [
    f.use.join && num(f.join) && { name: '가맹 가입비', amount: num(f.join) },
    f.use.edu && num(f.edu) && { name: '교육비', amount: num(f.edu) },
    f.use.deposit && num(f.deposit) && { name: '계약이행보증금', amount: num(f.deposit), taxable: false },
    f.xName.trim() && num(f.xAmt) && { name: f.xName.trim(), amount: num(f.xAmt) },
  ].filter(Boolean) as { name: string; amount: number; taxable?: boolean }[];

export function OpenBillN({ c }: { c: AcctCtx }) {
  const [stores, setStores] = useState<Store[]>([]);
  const [list, setList] = useState<Bill[] | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  const [fees, setFees] = useState<Fees | null>(null);
  const [f, setF] = useState<OpenForm>({ storeId: '', join: '', edu: '', deposit: '', use: { join: true, edu: true, deposit: true }, xName: '', xAmt: '', due: addDays(kstToday(), 7) });
  const [dlg, setDlg] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Store[]>('stores')
      .then((s) => {
        const ok = s.filter((x) => x.type !== 'PARTNER' && x.status !== 'CLOSED');
        setStores(ok);
        setF((v) => ({ ...v, storeId: v.storeId || ok.find((x) => x.status === 'PREPARING')?.id || ok[0]?.id || '' }));
      })
      .catch((e: Error) => toast(e.message));
    api<{ openFees: Fees }>('billing/settings')
      .then((s) => {
        setFees(s.openFees);
        setF((v) => ({ ...v, join: String(s.openFees.join), edu: String(s.openFees.edu), deposit: String(s.openFees.deposit) }));
      })
      .catch((e: Error) => toast(e.message));
  }, []);
  useEffect(() => {
    let dead = false;
    setErr('');
    api<Bill[]>('billing/bills?filter=all')
      .then((b) => !dead && setList(b.filter((x) => x.kind === 'OPEN')))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [c.tick, again]);

  const make = async () => {
    const items = itemsOf(f);
    if (!f.storeId) return toast('매장을 골라 주세요');
    if (!items.length) return toast('청구할 항목을 골라 주세요');
    setBusy(true);
    try {
      const b = await api<Bill>('billing/manual', { body: { kind: 'OPEN', storeId: f.storeId, items, dueAt: f.due } });
      toast(`${b.no} 청구서를 만들었어요`);
      setDlg(false);
      c.changed();
      c.openBill(b.id);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (err)
    return (
      <div className="tb-stack tb-acct-n tb-acctb">
        <AcctErr what="오픈비 청구 내역" msg={err} retry={() => setAgain((x) => x + 1)} />
      </div>
    );
  if (!list)
    return (
      <div className="tb-stack tb-acct-n tb-acctb">
        <AcctSk label="오픈비 청구 내역을 불러오는 중" />
      </div>
    );

  const m = moneyOf(list);
  const billed = new Set(m.live.map((b) => b.storeId));
  const prep = stores.filter((s) => s.status === 'PREPARING');
  const todo = prep.filter((s) => !billed.has(s.id));
  const open = () => {
    // 오픈 준비 중인데 청구서가 없는 매장을 먼저 고른다
    if (todo[0] && billed.has(f.storeId)) setF((v) => ({ ...v, storeId: todo[0].id }));
    setDlg(true);
  };

  return (
    <div className="tb-stack tb-acct-n tb-acctb">
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">오픈비 청구</p>
          <p className="tb-hero-v">
            <Won v={sumOf(m.live.map((b) => b.amount)) / 1e4} />
          </p>
          <p className="tb-hero-d">
            <span>{m.live.length ? `지금까지 청구서 ${m.live.length}장` : '아직 만든 청구서가 없어요'}</span>
          </p>
          <LvBar gs={list.map((b) => grpOf(b, b.amount))} unit="장" />
          <dl className="tb-kv">
            <div>
              <dt>받은 돈</dt>
              <dd>
                <span>다 받음 {m.paidAll}장</span>
                {manW(m.paid)}
              </dd>
            </div>
            <div>
              <dt>받을 돈</dt>
              <dd className={m.late.length ? 'tb-down' : ''}>
                <span>{m.late.length ? `연체 ${m.late.length}장 포함` : `${m.open.length}장`}</span>
                {manW(m.left)}
              </dd>
            </div>
            <div>
              <dt>오픈 준비 매장</dt>
              <dd>
                <span>그중 청구 전 {todo.length}곳</span>
                {prep.length}곳
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <div className="tb-acctb-side">
            <header className="tb-sec-h">
              <h2>{todo.length ? `오픈비를 청구하지 않은 곳 ${todo.length}곳` : '오픈비 청구서 만들기'}</h2>
              <p>{todo.length ? '오픈 준비 중인 매장' : ''}</p>
            </header>
            {todo.length ? (
              <ul className="tb-acctb-pend" aria-label={`오픈비를 청구하지 않은 곳 ${todo.length}곳`}>
                {todo.map((s) => (
                  <li key={s.id}>
                    <span className="tb-acctb-pend-n">{storeShort(s.name)}</span>
                    <span className="tb-acctb-pend-v is-mute">오픈 준비</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="tb-acctb-msg">
                {prep.length ? '오픈 준비 중인 매장은 모두 청구서를 만들었어요. ' : '오픈 준비 중인 매장이 없어요. '}새 가맹점은 매장 메뉴에서 먼저 &lsquo;오픈 준비&rsquo;로 추가해 주세요.
              </p>
            )}
            {fees ? (
              <p className="tb-acctb-msg is-s">
                기본 금액: 가입비 {manW(fees.join)} · 교육비 {manW(fees.edu)} · 보증금 {manW(fees.deposit)} (현행 가맹계약서 기준)
              </p>
            ) : null}
            <div className="tb-acctb-do">
              {c.canWrite ? (
                <>
                  <button type="button" className="tb-btn tb-btn-pri" onClick={open}>
                    오픈비 청구서 만들기
                  </button>
                  <button type="button" className="tb-btn tb-btn-text" onClick={() => c.go('set')}>
                    기본 금액 바꾸기
                    <Icon name="chevR" size={16} />
                  </button>
                </>
              ) : (
                <p>회계 수정 권한이 있어야 만들 수 있어요</p>
              )}
            </div>
          </div>
        </div>
      </TbPanel>
      <TbPanel title="오픈비 청구 내역" note={list.length ? `${list.length}장 · 청구서 보기를 누르면 입금 처리` : undefined}>
        {!list.length ? (
          <p className="tb-empty">아직 오픈비 청구서가 없어요</p>
        ) : (
          <div className="tb-tw">
            <table className="tb-table tb-acctb-tb">
              <thead>
                <tr>
                  <th className="l">매장</th>
                  <th className="l">청구 번호</th>
                  <th>청구액</th>
                  <th className="l">상태</th>
                  <th>
                    <span className="tb-sr">청구서</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id}>
                    <td className="l">
                      <span className="tb-acctb-nm">{storeShort(b.storeName)}</span>
                    </td>
                    <td className="l tb-acctb-sub-c">{b.no}</td>
                    <td className="b">{wonS(b.amount)}</td>
                    <td className="l">
                      <BillLv b={b} amount={b.amount} />
                    </td>
                    <td>
                      <button type="button" className="tb-btn tb-btn-text" onClick={() => c.openBill(b.id)} aria-label={`${b.storeName} 청구서 보기`}>
                        청구서 보기
                        <Icon name="chevR" size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TbPanel>
      {dlg ? <OpenDialog f={f} setF={setF} stores={stores} fees={fees} busy={busy} onMake={() => void make()} onClose={() => !busy && setDlg(false)} /> : null}
    </div>
  );
}

/* ---------- 오픈비 청구서 만들기 창 (옛 왼쪽 카드의 입력을 그대로) ---------- */
function OpenDialog({
  f,
  setF,
  stores,
  fees,
  busy,
  onMake,
  onClose,
}: {
  f: OpenForm;
  setF: (v: OpenForm) => void;
  stores: Store[];
  fees: Fees | null;
  busy: boolean;
  onMake: () => void;
  onClose: () => void;
}) {
  const items = itemsOf(f);
  const tot = sumOf(items.map((i) => i.amount));
  const free = sumOf(items.filter((i) => i.taxable === false).map((i) => i.amount));
  const line = (k: 'join' | 'edu' | 'deposit', label: string, sub?: string) => (
    <div className={`tb-acctb-it ${f.use[k] ? '' : 'is-off'}`}>
      <label className="tb-acctb-ck">
        <input type="checkbox" checked={f.use[k]} onChange={(e) => setF({ ...f, use: { ...f.use, [k]: e.target.checked } })} />
        <span>
          {label}
          {sub ? <em>{sub}</em> : null}
        </span>
      </label>
      <span className="tb-acctb-amt">
        <input className="tb-in" inputMode="numeric" aria-label={`${label} 금액`} value={comma(f[k])} onChange={(e) => setF({ ...f, [k]: digits(e.target.value) })} />
        <em>원</em>
      </span>
    </div>
  );
  return (
    <AcctDialog
      title="오픈비 청구서 만들기"
      sub="가맹점이 문을 열기 전에 받는 돈을 청구서 한 장으로 만들어요"
      onClose={onClose}
      foot={
        <>
          <button type="button" className="tb-btn" onClick={onClose} disabled={busy}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={onMake} disabled={busy}>
            {busy ? '만드는 중…' : '오픈비 청구서 만들기'}
          </button>
        </>
      }
    >
      <div className="tb-acctb-form">
        <div className="tb-acctb-fg">
          <span className="tb-acctb-fl">매장</span>
          <TbSelect
            label="매장"
            value={f.storeId}
            searchable={stores.length > 7}
            onChange={(v) => setF({ ...f, storeId: v })}
            options={stores.map((s) => ({ value: s.id, label: s.name, hint: s.status === 'PREPARING' ? '오픈 준비' : undefined }))}
          />
          <p className="tb-acctb-fh">새 가맹점은 매장 메뉴에서 먼저 &lsquo;오픈 준비&rsquo;로 추가해 주세요.</p>
        </div>
        <fieldset className="tb-acctb-items">
          <legend className="tb-acctb-fl">청구할 항목</legend>
          {line('join', '가맹 가입비')}
          {line('edu', '교육비')}
          {line('deposit', '계약이행보증금', '예치금 · 세금계산서 제외')}
          <div className="tb-acctb-it">
            <input className="tb-in" placeholder="기타 항목 (선택) 예: 인테리어 감리비" aria-label="기타 항목 이름" value={f.xName} onChange={(e) => setF({ ...f, xName: e.target.value })} />
            <span className="tb-acctb-amt">
              <input className="tb-in" inputMode="numeric" placeholder="금액" aria-label="기타 항목 금액" value={comma(f.xAmt)} onChange={(e) => setF({ ...f, xAmt: digits(e.target.value) })} />
              <em>원</em>
            </span>
          </div>
        </fieldset>
        <label className="tb-acctb-fg">
          <span className="tb-acctb-fl">납부 기한</span>
          <DateField className="tb-acctb-date" ariaLabel="납부 기한" value={f.due} onChange={(v) => setF({ ...f, due: v })} />
        </label>
        <div className="tb-acctb-sum">
          <span>청구 합계</span>
          <b>{wonS(tot)}</b>
          {free ? <em>보증금 {wonS(free)}은 세금계산서에서 빠져요</em> : null}
        </div>
        {fees ? (
          <p className="tb-acctb-fh">
            기본값은 현행 가맹계약서 기준이에요 (가입비 {wonS(fees.join)} · 교육비 {wonS(fees.edu)} · 보증금 {wonS(fees.deposit)}). 회계 설정에서 바꿀 수 있어요.
          </p>
        ) : null}
      </div>
    </AcctDialog>
  );
}
