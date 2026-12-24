'use client';

import '../contract/v2/form-n.css';
import { useEffect, useState } from 'react';
import { TbPanel, TbStats, TbStepper, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { addYm, ymLabel, ymNow } from '../acct/shared';
import { AcctErr, AcctSk, manW, mLabel, pctOf, wonS } from '../acct/v2/acct-kit';
import { Ask, ContractDialog } from '../contract/v2/dialog-n';
import { dur, hours, taxLabel } from './kit';
import { printSlips, type SlipLine } from './pay-print';

interface Line extends SlipLine {
  staffId: string;
  active: boolean;
  open: number;
  belowMin: boolean;
  weeks: { from: string; to: string; minutes: number; pending: boolean; juhuMin: number }[];
}
interface StorePay {
  storeId: string;
  storeName: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  fivePlus: boolean;
  sales: number;
  lines: Line[];
  total: { minutes: number; base: number; juhu: number; overtime: number; night: number; gross: number; net: number; deduct: number; open: number; pending: boolean };
  confirmed: { at: string; gross: number; net: number; expense: boolean } | null;
}
interface PayRes {
  month: string;
  today: string;
  config: Config;
  stores: StorePay[];
  prevGross: number | null;
}
interface Config {
  minWage: number;
  rates: { pension: number; health: number; care: number; employ: number };
}

const COMPANY = '주식회사 푸름에프엔비';

/** 분석 탭: 달마다 매장별 · 직원별 월급(기본급 · 주휴 · 가산 · 공제) · 매출 대비 인건비 · 확정 */
export function PayN({ canWrite }: { canWrite: boolean }) {
  const cur = ymNow();
  const [ym, setYm] = useState(cur);
  const [d, setD] = useState<PayRes | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState('');
  const [undo, setUndo] = useState<StorePay | null>(null);
  const [cfg, setCfg] = useState(false);

  useEffect(() => {
    let dead = false;
    setErr('');
    api<PayRes>(`attend/pay?month=${ym}`)
      .then((r) => !dead && setD(r))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [ym, tick]);

  const confirm = async (s: StorePay) => {
    setBusy(s.storeId);
    try {
      const r = await api<{ gross: number; expense: boolean }>('attend/pay/confirm', { body: { month: ym, storeId: s.storeId } });
      toast(r.expense ? `확정했어요 · 회계 비용(인건비)에 ${wonS(r.gross)} 넣었어요` : '확정했어요 · 가맹점이라 본사 비용에는 넣지 않아요');
      setTick((t) => t + 1);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const unconfirm = async (s: StorePay) => {
    setBusy(s.storeId);
    try {
      await api('attend/pay/unconfirm', { body: { month: ym, storeId: s.storeId } });
      toast(s.confirmed?.expense ? '확정을 풀고 회계 비용에서도 뺐어요' : '확정을 풀었어요');
      setUndo(null);
      setTick((t) => t + 1);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy('');
    }
  };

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
      <button type="button" className="tb-btn" onClick={() => setCfg(true)}>
        최저임금 · 보험 요율
      </button>
    </div>
  );

  if (err)
    return (
      <div className="tb-stack tb-att">
        {ctl}
        <AcctErr what="월급 분석" msg={err} retry={() => setTick((t) => t + 1)} />
      </div>
    );
  if (!d || d.month !== ym)
    return (
      <div className="tb-stack tb-att">
        {ctl}
        <AcctSk label="월급을 계산하는 중" />
      </div>
    );

  const S = d.stores;
  const gross = S.reduce((a, s) => a + s.total.gross, 0);
  const net = S.reduce((a, s) => a + s.total.net, 0);
  const mins = S.reduce((a, s) => a + s.total.minutes, 0);
  const juhu = S.reduce((a, s) => a + s.total.juhu, 0);
  const sales = S.reduce((a, s) => a + s.sales, 0);
  const people = new Set(S.flatMap((s) => s.lines.map((l) => l.staffId))).size;
  const direct = S.filter((s) => s.type === 'DIRECT').reduce((a, s) => a + s.total.gross, 0);
  const below = S.flatMap((s) => s.lines.filter((l) => l.belowMin)).length;

  return (
    <div className="tb-stack tb-att">
      {ctl}
      <TbPanel>
        <TbStats
          items={[
            { label: `${mLabel(ym)} 알바 인건비`, value: manW(gross), sub: d.prevGross ? `지난달 확정 ${manW(d.prevGross)}` : `${people}명 · ${dur(mins)}` },
            { label: '실지급 (공제 뒤)', value: manW(net), sub: `공제 ${manW(gross - net)}` },
            { label: '주휴수당', value: manW(juhu), sub: gross ? `인건비의 ${pctOf(juhu, gross)}%` : undefined },
            { label: '매출 대비 인건비', value: sales ? `${((gross / sales) * 100).toFixed(1)}%` : '—', sub: sales ? `매출 ${manW(sales)}` : '매출 없음' },
            { label: '직영 (본사 비용)', value: manW(direct), sub: '확정하면 회계 비용에' },
          ]}
        />
        {below ? (
          <p className="tb-acct-hint">
            <TbTag tone="warn">최저임금 미만</TbTag> 시급이 최저시급({wonS(d.config.minWage)})보다 낮은 직원이 {below}명 있어요. 계정 탭에서 시급을 고쳐 주세요.
          </p>
        ) : null}
      </TbPanel>

      {S.length ? (
        S.map((s) => (
          <TbPanel
            key={s.storeId}
            title={
              <>
                {s.storeName} <TbTag>{s.type === 'DIRECT' ? '직영' : '가맹'}</TbTag>
                {s.fivePlus ? <TbTag tone="info">5인 이상</TbTag> : null}
                {s.confirmed ? <TbTag tone="accent">확정</TbTag> : null}
              </>
            }
            note={`${s.lines.length}명 · ${dur(s.total.minutes)} · 인건비 ${wonS(s.total.gross)}${s.sales ? ` · 매출 대비 ${((s.total.gross / s.sales) * 100).toFixed(1)}%` : ''}`}
            actions={
              <>
                <button
                  type="button"
                  className="tb-btn"
                  onClick={() =>
                    printSlips(
                      ym,
                      s.storeName,
                      COMPANY,
                      s.lines.map((l) => ({ ...l, tax: taxLabel(l.tax) })),
                    )
                  }
                >
                  임금명세서
                </button>
                {canWrite ? (
                  s.confirmed ? (
                    <button type="button" className="tb-btn" onClick={() => setUndo(s)} disabled={busy === s.storeId}>
                      확정 풀기
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="tb-btn tb-btn-pri"
                      onClick={() => void confirm(s)}
                      disabled={busy === s.storeId || s.total.open > 0}
                      title={s.total.open ? '퇴근 안 찍은 기록을 먼저 고쳐 주세요' : undefined}
                    >
                      {busy === s.storeId ? '하는 중…' : s.type === 'DIRECT' ? '확정 · 비용에 넣기' : '확정'}
                    </button>
                  )
                ) : null}
              </>
            }
          >
            {s.total.open ? (
              <p className="tb-acct-hint tb-acct-warn">퇴근을 안 찍은 기록이 {s.total.open}건 있어요. 기록 탭에서 고쳐야 확정할 수 있어요.</p>
            ) : null}
            {s.confirmed && s.confirmed.gross !== s.total.gross ? (
              <p className="tb-acct-hint tb-acct-warn">
                확정한 뒤 기록이 바뀌었어요 (확정 {wonS(s.confirmed.gross)} → 지금 {wonS(s.total.gross)}). 확정을 풀고 다시 확정해 주세요.
              </p>
            ) : null}
            <div className="tb-tw">
              <table className="tb-table">
                <thead>
                  <tr>
                    <th className="l">직원</th>
                    <th>시급</th>
                    <th>일수</th>
                    <th>근무(시간)</th>
                    <th>기본급</th>
                    <th>주휴수당</th>
                    <th>가산</th>
                    <th>지급 합계</th>
                    <th>공제</th>
                    <th>실지급</th>
                  </tr>
                </thead>
                <tbody>
                  {s.lines.map((l) => (
                    <tr key={l.staffId}>
                      <td className="l b">
                        {l.name}
                        {!l.active ? <span className="tb-cell-s"> (퇴사)</span> : null}
                      </td>
                      <td className={l.belowMin ? 'tb-acct-loss' : undefined}>{wonS(l.wage)}</td>
                      <td>{l.days}</td>
                      <td>{hours(l.minutes)}</td>
                      <td>{wonS(l.base)}</td>
                      <td>{wonS(l.juhu)}</td>
                      <td>{l.overtime + l.night ? wonS(l.overtime + l.night) : '—'}</td>
                      <td className="b">{wonS(l.gross)}</td>
                      <td>
                        {l.deduct.total ? wonS(l.deduct.total) : '—'}
                        <span className="tb-cell-s"> {taxLabel(l.tax)}</span>
                      </td>
                      <td className="b">{wonS(l.net)}</td>
                    </tr>
                  ))}
                  <tr className="tot">
                    <td className="l">합계</td>
                    <td />
                    <td />
                    <td>{hours(s.total.minutes)}</td>
                    <td>{wonS(s.total.base)}</td>
                    <td>{wonS(s.total.juhu)}</td>
                    <td>{s.total.overtime + s.total.night ? wonS(s.total.overtime + s.total.night) : '—'}</td>
                    <td>{wonS(s.total.gross)}</td>
                    <td>{wonS(s.total.deduct)}</td>
                    <td>{wonS(s.total.net)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            {s.total.pending ? <p className="tb-cell-s tb-att-note">아직 안 끝난 주의 주휴수당은 그 주 일요일이 지나야 더해져요.</p> : null}
          </TbPanel>
        ))
      ) : (
        <TbPanel>
          <p className="tb-empty">{mLabel(ym)} 출퇴근 기록이 없어요.</p>
        </TbPanel>
      )}

      <p className="tb-foot">
        계산 기준: 근무시간은 휴게(4.5시간 이상 30분, 9시간 이상 1시간 · 기록에서 따로 넣으면 그 값)를 뺀 시간. 주휴수당은 한 주(월~일) 15시간 이상이면 (주 근무시간 ÷
        40, 최대 1) × 8시간 × 시급으로, 그 주 일요일이 있는 달에 넣어요(실제 근무시간으로 계산하고 결근 여부는 보지 않아요). 5인 이상 매장만 연장 · 야간 0.5배를 더하고,
        휴일 가산 · 4대보험 사업주 몫 · 근로소득세(간이세액)는 넣지 않아요. 직영 매장은 확정하면 회계 › 비용에 &lsquo;인건비&rsquo;로 들어가요. 실제 지급 전에
        노무사 · 세무사 확인을 권해요.
      </p>

      {undo ? (
        <ContractDialog
          title={`${undo.storeName} 확정 풀기`}
          size="s"
          onClose={() => setUndo(null)}
          footer={
            <Ask
              text={undo.confirmed?.expense ? '확정을 풀면 회계 비용에 넣은 인건비도 지워져요. 풀까요?' : '확정을 풀까요?'}
              go="확정 풀기"
              onGo={() => void unconfirm(undo)}
              onBack={() => setUndo(null)}
              busy={busy === undo.storeId}
            />
          }
        >
          <p className="tb-cell-s">기록을 고친 뒤 다시 확정하면 새 금액으로 들어가요.</p>
        </ContractDialog>
      ) : null}
      {cfg ? <CfgDlg c={d.config} canWrite={canWrite} onClose={() => setCfg(false)} onSaved={() => setTick((t) => t + 1)} /> : null}
    </div>
  );
}

function CfgDlg({ c, canWrite, onClose, onSaved }: { c: Config; canWrite: boolean; onClose: () => void; onSaved: () => void }) {
  const [minWage, setMinWage] = useState(String(c.minWage));
  const [r, setR] = useState({ pension: String(c.rates.pension), health: String(c.rates.health), care: String(c.rates.care), employ: String(c.rates.employ) });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await api('attend/config', {
        method: 'PUT',
        body: {
          minWage: Number(minWage.replace(/[^\d]/g, '')),
          rates: { pension: Number(r.pension), health: Number(r.health), care: Number(r.care), employ: Number(r.employ) },
        },
      });
      toast('저장했어요');
      onSaved();
      onClose();
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };
  const f = (k: keyof typeof r, label: string) => (
    <label className="tb-contract-fl">
      <span>{label} (%)</span>
      <input className="tb-in" inputMode="decimal" value={r[k]} disabled={!canWrite} onChange={(e) => setR({ ...r, [k]: e.target.value.replace(/[^\d.]/g, '') })} />
    </label>
  );
  return (
    <ContractDialog
      title="최저임금 · 4대보험 요율"
      note="해마다 바뀌어요. 1월에 고시된 값으로 바꿔 주세요"
      size="s"
      onClose={onClose}
      footer={
        <>
          <p className="tb-contract-dlg-hint" />
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          {canWrite ? (
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => void save()} disabled={busy}>
              저장
            </button>
          ) : null}
        </>
      }
    >
      <div className="tb-contract-fgrid">
        <label className="tb-contract-fl is-wide">
          <span>최저시급 (원)</span>
          <input className="tb-in" inputMode="numeric" value={minWage} disabled={!canWrite} onChange={(e) => setMinWage(e.target.value.replace(/[^\d]/g, ''))} />
        </label>
        {f('pension', '국민연금 근로자 몫')}
        {f('health', '건강보험 근로자 몫')}
        {f('care', '장기요양 (건강보험료 대비)')}
        {f('employ', '고용보험 근로자 몫')}
        <p className="tb-contract-fl is-wide tb-cell-s">처음 값은 2026년 기준이에요. 4대보험 공제를 고른 직원에게만 쓰여요.</p>
      </div>
    </ContractDialog>
  );
}
