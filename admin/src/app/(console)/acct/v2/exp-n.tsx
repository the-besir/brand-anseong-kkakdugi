'use client';

import '../../contract/v2/form-n.css';
import '../../contract/v2/detail-n.css';
import './acct-exp-n.css';
import { useEffect, useRef, useState } from 'react';
import { Icon, TbPanel, TbSeg, TbStepper, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { Ask, ContractDialog } from '../../contract/v2/dialog-n';
import { addYm, sumOf, ymLabel, ymNow } from '../shared';
import { useOption } from '@/design/options';
import { AcctErr, AcctSk, manW, mLabel, wonS, Won, XMark } from './acct-kit';

/* =====================================================================
 * 비용 2차: "이 달 본사가 얼마를 어디에 썼나"를 먼저 보여 주고, 그 아래에 낱낱의 내역.
 *   ① 윗부분 왼쪽: N월 본사 비용 · 고정비 · 그때그때 나간 돈 · 지난달 비용
 *      윗부분 오른쪽: 항목별 막대 (누르면 아래 내역을 그 항목만)
 *   ② 비용 내역: 줄을 누르면 고치기 창 (지우기도 그 창에서 한 번 더 묻고)
 *   넣기 · 고치기는 계약서 2차 팝업 틀(ContractDialog)을 그대로 쓴다.
 * 데이터 · 처리는 옛 ExpTab 과 같다: acct/expenses (GET · POST · DELETE) · acct/expenses/copy-fixed.
 * 지난달 비교만 본사 손익이 쓰는 acct/expenses/totals 를 한 번 더 읽는다.
 * ===================================================================== */

const EXP_CAT = ['인건비', '임대료', '마케팅 · 광고', '물류 운송비', '물품 매입(물류 외)', '세금 · 공과금', '수수료 · 이자', '기타'];

interface Expense {
  id: string;
  period: string;
  category: string;
  amount: number;
  memo: string | null;
  fixed: boolean;
}

const KIND = [
  ['once', '이번 달만'],
  ['fixed', '매달 나가는 고정비'],
] as const;

/** 금액 칸: 숫자만 남기되 맨 앞 빼기(환급 · 정정)는 옛 화면처럼 받는다 */
const cleanAmt = (s: string) => {
  const t = s.trim();
  const neg = t.startsWith('-') || t.startsWith('−');
  const d = t.replace(/[^\d]/g, '');
  return d ? `${neg ? '-' : ''}${d}` : neg ? '-' : '';
};
const showAmt = (raw: string) => {
  if (!raw || raw === '-') return raw;
  const neg = raw.startsWith('-');
  return `${neg ? '-' : ''}${Number(raw.replace('-', '')).toLocaleString('ko-KR')}`;
};

/** 항목 순서는 옛 화면 목록 순서. 목록에 없는 항목이 들어와도 뒤에 붙여 빠뜨리지 않는다 */
/** 항목 색 (acct_expbar C). 순위가 아니라 항목에 붙는다: 거르거나 달이 바뀌어도 같은 항목은 같은 색.
 *  색맹 구분 검사 통과(인접 ΔE 11.4 이상). 기타는 일부러 회색 */
const CAT_COLOR: Record<string, string> = {
  인건비: 'var(--cobalt-600)',
  임대료: 'var(--orange-500)',
  '마케팅 · 광고': 'var(--teal-600)',
  '물류 운송비': 'var(--pink-600)',
  '물품 매입(물류 외)': 'var(--yellow-700)',
  '세금 · 공과금': 'var(--sky-600)',
  '수수료 · 이자': 'var(--green-600)',
};
const catColor = (c: string) => CAT_COLOR[c] ?? 'var(--cool-500)';
const catOrder = (rows: Expense[]) => [...EXP_CAT, ...[...new Set(rows.map((r) => r.category))].filter((c) => !EXP_CAT.includes(c))];

export function ExpN() {
  const cur = ymNow();
  const [ym, setYm] = useState(cur);
  // ym = 이 목록이 어느 달 것인지. 달을 넘기는 동안 옛 달 목록에 새 달 이름이 붙지 않게 한다
  const [d, setD] = useState<{ ym: string; rows: Expense[] } | null>(null);
  const [prev, setPrev] = useState<{ ym: string; v: number | null } | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  const [cat, setCat] = useState<string | null>(null);
  /** "어디에 썼나" 막대 색 (acct_expbar, 2026-12-19 '그래프에 왜 색상이 없어') */
  const bar = useOption('acct_expbar');
  const [dlg, setDlg] = useState<{ e: Expense | null } | null>(null);
  const [copying, setCopying] = useState(false);

  useEffect(() => {
    let dead = false;
    setErr('');
    api<Expense[]>(`acct/expenses?period=${ym}`)
      .then((rows) => !dead && setD({ ym, rows }))
      .catch((e: Error) => !dead && setErr(e.message));
    // 지난달 비교 (못 읽으면 비교만 빠진다)
    const pm = addYm(ym, -1);
    api<Record<string, number>>(`acct/expenses/totals?from=${pm}&to=${pm}`)
      .then((t) => !dead && setPrev({ ym, v: t[pm] ?? 0 }))
      .catch(() => !dead && setPrev({ ym, v: null }));
    return () => {
      dead = true;
    };
  }, [ym, again]);
  // 달을 바꾸면 항목 거르기를 푼다
  useEffect(() => setCat(null), [ym]);

  const copyFixed = async () => {
    setCopying(true);
    try {
      const r = await api<{ added: number; skipped: number }>('acct/expenses/copy-fixed', { body: { period: ym } });
      toast(r.added ? `고정비 ${r.added}건을 불러왔어요${r.skipped ? ` · ${r.skipped}건은 이미 있어요` : ''}` : '이미 모두 불러왔어요');
      setAgain((x) => x + 1);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setCopying(false);
    }
  };

  /** 창에서 넣고 · 고치고 · 지운 결과를 목록에 바로 반영 (옛 화면처럼 다시 부르지 않는다) */
  const patch = (fn: (rows: Expense[]) => Expense[]) => setD((o) => (o ? { ...o, rows: fn(o.rows) } : o));

  const ctl = (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" onPrev={() => setYm(addYm(ym, -1))} onNext={() => setYm(addYm(ym, 1))}>
        {ymLabel(ym)}
      </TbStepper>
      {ym !== cur ? (
        <button type="button" className="tb-btn" onClick={() => setYm(cur)}>
          이번 달
        </button>
      ) : null}
      <span className="tb-grow" />
      <button type="button" className="tb-btn" onClick={copyFixed} disabled={copying}>
        {copying ? '불러오는 중…' : '지난달 고정비 불러오기'}
      </button>
      <button type="button" className="tb-btn tb-btn-pri" onClick={() => setDlg({ e: null })}>
        비용 넣기
      </button>
    </div>
  );

  const dialog = dlg ? (
    <ExpDlg
      ym={ym}
      e={dlg.e}
      onClose={() => setDlg(null)}
      onAdded={(x) => patch((r) => [...r, x])}
      onReplaced={(old, x) => patch((r) => r.map((y) => (y.id === old ? x : y)))}
      onRemoved={(id) => patch((r) => r.filter((y) => y.id !== id))}
    />
  ) : null;

  if (err)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctErr what="비용" msg={err} retry={() => setAgain((x) => x + 1)} />
        {dialog}
      </div>
    );
  if (!d)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctSk label="비용을 불러오는 중" />
        {dialog}
      </div>
    );

  const sym = d.ym;
  const busy = sym !== ym;
  const L = d.rows;
  const total = sumOf(L.map((r) => r.amount));
  const fx = L.filter((r) => r.fixed);
  const fxSum = sumOf(fx.map((r) => r.amount));
  const pv = prev && prev.ym === sym ? prev.v : null;
  const diff = pv == null ? null : total - pv;
  const order = catOrder(L);
  const cats = order
    .map((c) => {
      const rs = L.filter((r) => r.category === c);
      return { c, n: rs.length, s: sumOf(rs.map((r) => r.amount)), f: sumOf(rs.filter((r) => r.fixed).map((r) => r.amount)) };
    })
    .filter((x) => x.n);
  const mx = Math.max(1, ...cats.map((x) => Math.abs(x.s)));
  // 내역은 항목 순서 → 큰 금액 순 (위 막대와 같은 순서로 읽히게)
  const shown = L.filter((r) => !cat || r.category === cat).sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category) || b.amount - a.amount);

  return (
    <div className={`tb-stack tb-acct-n ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
      {ctl}
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">
            {mLabel(sym)} 본사 비용
            {sym === cur ? <TbTag tone="accent">이번 달</TbTag> : null}
          </p>
          <p className="tb-hero-v">
            <Won v={total / 1e4} />
          </p>
          <p className="tb-hero-d">
            <span>{L.length ? `${L.length}건 넣었어요` : '아직 넣은 비용이 없어요'}</span>
          </p>
          <dl className="tb-kv">
            <div>
              <dt>매달 나가는 고정비</dt>
              <dd>
                <span>{fx.length}건</span>
                {manW(fxSum)}
              </dd>
            </div>
            <div>
              <dt>그때그때 나간 돈</dt>
              <dd>
                <span>{L.length - fx.length}건</span>
                {manW(total - fxSum)}
              </dd>
            </div>
            <div>
              <dt>지난달 비용</dt>
              <dd>
                {diff != null && pv ? <span>{diff === 0 ? '같아요' : `이번 달이 ${manW(Math.abs(diff))} ${diff > 0 ? '많아요' : '적어요'}`}</span> : null}
                {pv == null ? '—' : manW(pv)}
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>어디에 썼나</h2>
            <p>{cats.length ? '항목을 누르면 아래 내역을 그 항목만 봐요' : '항목별로 모아 보여요'}</p>
          </header>
          {bar === 'b' && cats.length ? (
            <p className="tb-accte-key">
              <span className="is-fx">매달 고정</span>
              <span className="is-vr">그때그때</span>
            </p>
          ) : null}
          {cats.length ? (
            <ul className={`tb-accte-cats is-bar-${bar}`}>
              {cats.map((x) => (
                <li key={x.c}>
                  <button
                    type="button"
                    aria-pressed={cat === x.c}
                    onClick={() => setCat(cat === x.c ? null : x.c)}
                    aria-label={`${x.c} ${wonS(x.s)}, ${x.n}건${cat === x.c ? ', 거르는 중' : ''}`}
                  >
                    <span className="n">{x.c}</span>
                    <span className="tb-st-b">
                      {bar === 'b' && x.f > 0 && x.f < x.s ? (
                        <>
                          <i className="is-fx" style={{ width: `${((x.f / mx) * 100).toFixed(1)}%` }} />
                          <i className="is-vr" style={{ width: `${(((x.s - x.f) / mx) * 100).toFixed(1)}%` }} />
                        </>
                      ) : (
                        <i
                          className={bar === 'b' ? (x.f >= x.s ? 'is-fx' : 'is-vr') : undefined}
                          style={{ width: `${((Math.max(0, x.s) / mx) * 100).toFixed(1)}%`, ...(bar === 'c' ? { background: catColor(x.c) } : null) }}
                        />
                      )}
                    </span>
                    <b>{manW(x.s)}</b>
                    <span className="p">{total > 0 ? `${Math.round((x.s / total) * 100)}%` : ''}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tb-empty">이 달 넣은 비용이 없어요. 넣으면 본사 손익의 순이익이 계산돼요.</p>
          )}
        </div>
      </TbPanel>

      <TbPanel
        title="비용 내역"
        note={cat ? `${cat} ${shown.length}건 · ${wonS(sumOf(shown.map((r) => r.amount)))}` : `${ymLabel(sym)} · ${L.length}건`}
        actions={
          cat ? (
            <button type="button" className="tb-acct-chip" onClick={() => setCat(null)} aria-label={`${cat}만 보기 풀기`}>
              {cat}
              <XMark />
            </button>
          ) : null
        }
      >
        {shown.length ? (
          <ul className="tb-accte-list">
            {shown.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => setDlg({ e: r })} aria-label={`${r.category} ${r.memo ?? ''} ${wonS(r.amount)} 고치기`}>
                  <span className="c">
                    {bar === 'c' ? <i className="tb-accte-dot" style={{ background: catColor(r.category) }} aria-hidden="true" /> : null}
                    {r.category}
                    {r.fixed ? <TbTag>고정</TbTag> : null}
                  </span>
                  <span className={`m ${r.memo ? '' : 'is-none'}`}>{r.memo || '메모 없음'}</span>
                  <b>{wonS(r.amount)}</b>
                  <Icon name="chevR" size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="tb-accte-none">
            <p>이 달 넣은 비용이 없어요. 고정비는 지난달 것을 한 번에 불러올 수 있어요.</p>
            <button type="button" className="tb-btn" onClick={copyFixed} disabled={copying}>
              지난달 고정비 불러오기
            </button>
          </div>
        )}
      </TbPanel>
      <p className="tb-foot">
        넣은 비용은 본사 손익의 순이익 계산에 바로 들어가요. 매달 나가는 고정비로 표시해 두면 다음 달에 &lsquo;지난달 고정비 불러오기&rsquo;로 한 번에 넣을 수 있어요.
      </p>
      {dialog}
    </div>
  );
}

/* ---------- 비용 넣기 · 고치기 창 ---------- */
function ExpDlg({
  ym,
  e,
  onClose,
  onAdded,
  onReplaced,
  onRemoved,
}: {
  ym: string;
  e: Expense | null;
  onClose: () => void;
  onAdded: (x: Expense) => void;
  onReplaced: (oldId: string, x: Expense) => void;
  onRemoved: (id: string) => void;
}) {
  const [cat, setCat] = useState(e?.category ?? EXP_CAT[0]);
  const [amt, setAmt] = useState(e ? String(e.amount) : '');
  const [memo, setMemo] = useState(e?.memo ?? '');
  const [fixed, setFixed] = useState(e?.fixed ?? false);
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState(false);
  const [ask, setAsk] = useState(false);
  const [last, setLast] = useState<Expense | null>(null);
  const amtRef = useRef<HTMLInputElement>(null);

  // 팝업 틀이 열리며 자기 상자에 초점을 두므로, 그 다음에 금액 칸으로 옮긴다
  useEffect(() => {
    const t = setTimeout(() => amtRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, []);

  const amount = Number(amt.replace(/[^\d-]/g, ''));
  const changed = e ? cat !== e.category || amount !== e.amount || memo !== (e.memo ?? '') || fixed !== e.fixed : !!amt || !!memo;

  const save = async () => {
    if (!amount) {
      setMiss(true);
      amtRef.current?.focus();
      return;
    }
    if (e && !changed) return onClose();
    setBusy(true);
    try {
      if (!e) {
        // 옛 화면과 같은 값으로 넣는다. 넣고 나면 금액 · 메모만 비워 다음 것을 바로 넣는다 (항목 · 고정비는 그대로)
        const x = await api<Expense>('acct/expenses', { body: { period: ym, category: cat, amount, memo, fixed } });
        onAdded(x);
        setLast(x);
        setAmt('');
        setMemo('');
        setMiss(false);
        toast('추가했어요');
        amtRef.current?.focus();
      } else {
        // 고치는 API 가 따로 없어서, 같은 달에 고친 값으로 새로 넣고 옛 줄을 지운다.
        // 넣기가 먼저라 중간에 실패해도 비용이 사라지지 않는다 (지우기만 실패하면 두 줄이 남아 알려 준다)
        const x = await api<Expense>('acct/expenses', { body: { period: e.period, category: cat, amount, memo, fixed } });
        try {
          await api(`acct/expenses/${e.id}`, { method: 'DELETE' });
          onReplaced(e.id, x);
          toast('고쳤어요');
        } catch (err) {
          onAdded(x);
          toast(`고친 줄은 넣었는데 옛 줄을 못 지웠어요. 옛 줄을 지워 주세요 (${(err as Error).message})`);
        }
        onClose();
      }
    } catch (err) {
      toast((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const del = async () => {
    if (!e) return;
    setBusy(true);
    try {
      await api(`acct/expenses/${e.id}`, { method: 'DELETE' });
      onRemoved(e.id);
      toast('지웠어요');
      onClose();
    } catch (err) {
      toast((err as Error).message);
      setAsk(false);
    } finally {
      setBusy(false);
    }
  };

  const hint = miss && !amount ? '금액을 넣어 주세요' : last ? `방금 넣었어요 · ${last.category} ${wonS(last.amount)}` : e ? '' : '넣고 나면 칸이 비워져 다음 비용을 바로 넣을 수 있어요';

  return (
    <ContractDialog
      title={e ? '비용 고치기' : `${ymLabel(ym)} 비용 넣기`}
      note={e ? `${ymLabel(e.period)} · ${e.category} ${wonS(e.amount)}` : '넣은 비용은 본사 손익의 순이익에 바로 들어가요'}
      size="s"
      persist={changed}
      onClose={onClose}
      footer={
        ask && e ? (
          <Ask
            tone="risk"
            text={`${e.category} ${wonS(e.amount)}을 지울까요? 되돌릴 수 없어요.`}
            go="지우기"
            onGo={() => void del()}
            onBack={() => setAsk(false)}
            busy={busy}
          />
        ) : (
          <>
            {e ? (
              <button type="button" className="tb-btn tb-btn-text tb-contract-del" onClick={() => setAsk(true)} disabled={busy}>
                지우기
              </button>
            ) : null}
            <p className={`tb-contract-dlg-hint ${miss && !amount ? 'is-miss' : ''}`}>{hint}</p>
            <button type="button" className="tb-btn" onClick={onClose}>
              닫기
            </button>
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => void save()} disabled={busy}>
              {busy ? '하는 중…' : e ? '고치기' : '넣기'}
            </button>
          </>
        )
      }
    >
      <div className="tb-contract-fgrid tb-accte-form">
        {/* 항목 여덟 개를 한눈에: 선택 상자는 짧은 창 안에서 목록이 잘려 칸으로 펼쳐 둔다 */}
        <div className="tb-contract-fl is-wide">
          <span id="tb-accte-cat">항목</span>
          <div className="tb-accte-pick" role="group" aria-labelledby="tb-accte-cat">
            {catOrder(e ? [e] : []).map((c) => (
              <button key={c} type="button" aria-pressed={cat === c} onClick={() => setCat(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>
        <label className={`tb-contract-fl ${miss && !amount ? 'is-miss' : ''}`}>
          <span>금액</span>
          <span className="tb-accte-won">
            <input
              ref={amtRef}
              className={`tb-in ${miss && !amount ? 'is-warn' : ''}`}
              inputMode="numeric"
              placeholder="예: 3,500,000"
              value={showAmt(amt)}
              onChange={(ev) => setAmt(cleanAmt(ev.target.value))}
              onKeyDown={(ev) => ev.key === 'Enter' && !ev.nativeEvent.isComposing && void save()}
            />
            <em>원</em>
          </span>
          {miss && !amount ? <em className="tb-contract-fmiss">금액을 넣어 주세요</em> : null}
        </label>
        <div className="tb-contract-fl">
          <span>나가는 방식</span>
          <TbSeg full label="나가는 방식" items={KIND} value={fixed ? 'fixed' : 'once'} onChange={(k) => setFixed(k === 'fixed')} />
        </div>
        <label className="tb-contract-fl is-wide">
          <span>메모</span>
          <input
            className="tb-in"
            placeholder="예: 본사 직원 급여 3명"
            value={memo}
            onChange={(ev) => setMemo(ev.target.value)}
            onKeyDown={(ev) => ev.key === 'Enter' && !ev.nativeEvent.isComposing && void save()}
          />
        </label>
      </div>
    </ContractDialog>
  );
}
