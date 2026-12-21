'use client';

import './acct-n.css';
import { useCallback, useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, TbTabs, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { manW, wonS } from './acct-kit';
import { PlN } from './pl-n';
import { OplN } from './opl-n';
import { RoysetN } from './royset-n';
import { LogiProfN } from './logiprof-n';
import { ArN } from './ar-n';
import { ExpN } from './exp-n';
import { BillN } from './bill-n';
import { LogiBillN, OpenBillN, RoyBillN } from './bills-n';
import { TaxN } from './tax-n';
import { SetN } from './set-n';

/* =====================================================================
 * 회계 2차 (?skin=n) 뼈대.
 *  - 탭 11개는 옛 화면과 같은 이름 · 순서 · 키. 지금 탭은 주소 ?tab= 에서 바로 읽는다 (상태를 따로 두지 않는다)
 *  - 옛 화면 맨 위 숫자 칸 넷(미수금 · 이번 달 청구 · 이번 달 입금 · 입금 계좌)은
 *    제목 줄 오른쪽 '받을 돈' 버튼과 그 요약 창으로 옮겼다. 모든 탭에서 보인다
 *  - 새로 만든 탭: 본사 손익 · 점주 손익 · 로열티 · 물류 수익 (1부분, 2026-12-19)
 *    아직 안 만든 탭은 옛 내용을 .tb-legacy 로 감싸 그대로 그린다 (아래 N_TABS 에 넣으면 2차로 바뀐다)
 *  - 청구서 창(BillModal)과 옛 탭 본문은 page.tsx 에 있어서 props 로 받는다 (page.tsx 를 거꾸로 가져오지 않게)
 * ===================================================================== */

export const ACCT_TABS = [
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
export type AcctTab = (typeof ACCT_TABS)[number][0];
const isTab = (v: string): v is AcctTab => ACCT_TABS.some((t) => t[0] === v);

/** 탭 본문이 받는 것 */
export interface AcctCtx {
  canWrite: boolean;
  /** 청구서가 바뀔 때마다 1씩 는다 (다시 불러오기 신호) */
  tick: number;
  changed: () => void;
  /** 청구서 창 열기 */
  openBill: (id: string) => void;
  /** 다른 탭으로 */
  go: (t: AcctTab) => void;
}
/** 아직 2차로 안 만든 탭의 옛 본문 (page.tsx 가 그린다) */
export type AcctLegacyRender = (tab: AcctTab, c: AcctCtx) => ReactNode;
export interface BillModalProps {
  id: string;
  canWrite: boolean;
  bank: string | null;
  onClose: () => void;
  onChanged: () => void;
}
interface Summary {
  receivable: number;
  openCount: number;
  overdue: number;
  issuedThisMonth: number;
  paidThisMonth: number;
  bank: string | null;
}

/** 2차로 새로 만든 탭. 다음 작업자는 여기에 한 줄씩 더한다 */
const N_TABS: Partial<Record<AcctTab, (c: AcctCtx) => ReactNode>> = {
  pl: (c) => <PlN c={c} />,
  opl: () => <OplN />,
  royset: (c) => <RoysetN c={c} />,
  logiprof: () => <LogiProfN />,
  roy: (c) => <RoyBillN c={c} />,
  logi: (c) => <LogiBillN c={c} />,
  open: (c) => <OpenBillN c={c} />,
  ar: (c) => <ArN c={c} />,
  exp: () => <ExpN />,
  tax: (c) => <TaxN c={c} />,
  set: (c) => <SetN c={c} />,
};

/** Bill: 옛 청구서 창. 2차에서는 BillN(bill-n.tsx)을 쓰고, 옛 화면 page.tsx 가 넘기는 값은 받기만 한다 */
export function AcctN({ legacy }: { legacy: AcctLegacyRender; Bill?: ComponentType<BillModalProps> }) {
  const { me } = useMe();
  const canWrite = me?.access.acct === 'WRITE';
  const raw = useUrlParam('tab');
  const tab: AcctTab = isTab(raw) ? raw : 'pl';
  // 주소에 탭이 없거나 틀리면 기본 탭을 적는다. 주소를 직접 읽고 쓰니 링크로 연 탭을 덮지 않는다
  useEffect(() => {
    if (!isTab(new URLSearchParams(window.location.search).get('tab') ?? '')) setUrlParam('tab', 'pl');
  }, [raw]);
  const go = useCallback((k: AcctTab) => setUrlParam('tab', k), []);

  const [sum, setSum] = useState<Summary | null>(null);
  const [bill, setBill] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const changed = useCallback(() => setTick((t) => t + 1), []);
  const closeBill = useCallback(() => setBill(null), []);
  useEffect(() => {
    api<Summary>('billing/summary')
      .then(setSum)
      .catch((e: Error) => toast(e.message));
  }, [tick]);

  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const c: AcctCtx = { canWrite, tick, changed, openBill: setBill, go };
  const N = N_TABS[tab];
  const body: ReactNode = N ? N(c) : <div className="tb-legacy">{legacy(tab, c)}</div>;

  return (
    <>
      {acts ? createPortal(<Due sum={sum} go={go} />, acts) : null}
      <Tabs tab={tab} go={go} />
      {body}
      {bill ? <BillN id={bill} canWrite={canWrite} bank={sum?.bank ?? null} onClose={closeBill} onChanged={changed} /> : null}
    </>
  );
}

/* ---------- 탭 줄: 11개라 좁은 창에서는 옆으로 밀어서 본다 (공용 TbTabs 를 감싸기만) ---------- */
function Tabs({ tab, go }: { tab: AcctTab; go: (t: AcctTab) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ l: false, r: false });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const on = () => setMore({ l: el.scrollLeft > 1, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 1 });
    const ro = new ResizeObserver(on);
    ro.observe(el);
    el.addEventListener('scroll', on, { passive: true });
    on();
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', on);
    };
  }, []);
  // 고른 탭이 가려져 있으면 보이게 민다 (주소로 연 탭 포함)
  useEffect(() => {
    const el = box.current;
    const b = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !b) return;
    if (b.offsetLeft < el.scrollLeft || b.offsetLeft + b.offsetWidth > el.scrollLeft + el.clientWidth) el.scrollTo({ left: b.offsetLeft - 24 });
  }, [tab]);
  return (
    <div ref={box} className={`tb-acct-tabs ${more.l ? 'is-l' : ''} ${more.r ? 'is-r' : ''}`}>
      <TbTabs label="회계 보기" items={ACCT_TABS} value={tab} onChange={go} />
    </div>
  );
}

/* ---------- 제목 줄 오른쪽: 받을 돈 (옛 화면 맨 위 숫자 칸 넷) ---------- */
function Due({ sum, go }: { sum: Summary | null; go: (t: AcctTab) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', out);
    window.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', out);
      window.removeEventListener('keydown', key);
    };
  }, [open]);
  const to = (t: AcctTab) => {
    setOpen(false);
    go(t);
  };
  return (
    <div className="tb-acct-due" ref={root}>
      <button type="button" className="tb-btn" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>
        <span className="l">받을 돈</span>
        <b>{sum ? manW(sum.receivable) : '—'}</b>
        {sum?.overdue ? <span className="tb-lv is-risk">연체 {sum.overdue}건</span> : null}
        <Icon name="chevD" size={16} />
      </button>
      {open ? (
        <div className="tb-acct-due-pop" role="dialog" aria-label="청구 · 입금 요약">
          <p className="h">청구 · 입금</p>
          {sum ? (
            <dl className="tb-kv">
              <div>
                <dt>받을 돈 (미수금)</dt>
                <dd>
                  <span>
                    {sum.openCount}건{sum.overdue ? ` · 연체 ${sum.overdue}건` : ''}
                  </span>
                  {wonS(sum.receivable)}
                </dd>
              </div>
              <div>
                <dt>이번 달 청구</dt>
                <dd>{wonS(sum.issuedThisMonth)}</dd>
              </div>
              <div>
                <dt>이번 달 입금</dt>
                <dd>{wonS(sum.paidThisMonth)}</dd>
              </div>
              <div>
                <dt>입금 계좌</dt>
                <dd>{sum.bank ? sum.bank.split('/')[0].trim() : <span className="is-warn">아직 안 넣었어요</span>}</dd>
              </div>
            </dl>
          ) : (
            <p className="tb-empty">불러오는 중이에요</p>
          )}
          <p className="a">
            <button type="button" className="tb-btn" onClick={() => to('ar')}>
              미수 · 입금 보기
            </button>
            <button type="button" className="tb-btn" onClick={() => to('set')}>
              회계 설정
            </button>
          </p>
        </div>
      ) : null}
    </div>
  );
}
