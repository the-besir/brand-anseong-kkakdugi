'use client';

import { useEffect, useState } from 'react';
import { Icon, TbPanel, TbStepper, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { addYm, fmt, type RoyRowLite, sumOf, type SupRowLite, useLocal, ymLabel, ymNow } from '../shared';
import { AcctDialog, AcctErr, AcctSk, digits, man, mLabel, wonS, Won } from './acct-kit';

/* =====================================================================
 * 점주 손익 2차: "점주들이 벌고 있나, 어느 매장이 위험한가"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 점주 한 곳 평균 이익 · 상태 막대(적자 · 이익 얇음 · 남음 · 비용 입력 전 · 매출 없음)
 *      윗부분 오른쪽(선택지 acct_opl): A 매장별 나눔 막대 · B 본전선 · C 평균 매장 한 곳
 *   ② 매장 줄을 누르면 인건비 · 임대료 · 관리비를 넣는 창 (바로 계산, 저장하면 서버 acct/inputs)
 *   ③ 표로 보기: 옛 표 그대로 (칸 안에서 바로 고침)   ④ 가맹 상담용 수익 계산기
 * 계산은 옛 owner-pl.tsx 의 oplCalc 와 같다. 단위 만원.
 * ===================================================================== */

type Fix = { labor?: number; rent?: number; util?: number };
const ST0 = { other: 7, card: 1.5, dlvFee: 25 };

/** 옛 oplCalc 그대로: 재료비 = 발주 + 제때 밖 재료(매출 7%), 수수료 = 카드 1.5% (+ 배달), 관리비는 비우면 매출 5% */
function oplCalc(r: RoyRowLite, orderWon: number, f: Fix) {
  const sales = (r.sales ?? 0) / 1e4;
  const order = orderWon / 1e4;
  const dl = 0; // 배달 비중: 매장별 배달 매출 기록이 아직 없다
  const roy = r.amount != null ? r.amount / 1e4 : (sales * 2.2) / 100;
  const food = order + (sales * ST0.other) / 100;
  const fee = (sales * ST0.card) / 100 + (sales * dl * ST0.dlvFee) / 100;
  const fixedKnown = f.labor != null && f.rent != null;
  const util = f.util != null ? f.util : sales * 0.05;
  const fixed = (f.labor ?? 0) + (f.rent ?? 0) + util;
  const profit = sales - food - roy - fee - fixed;
  const varR = sales ? (food + roy + fee) / sales : 0;
  const be = varR < 1 ? fixed / (1 - varR) : null;
  return { sales, order, food, roy, fee, util, labor: f.labor ?? 0, rent: f.rent ?? 0, fixed, profit, rate: sales ? profit / sales : null, be, dl, fixedKnown };
}
type Calc = ReturnType<typeof oplCalc>;
type St = 'risk' | 'warn' | 'ok' | 'none' | 'prep';
const ST_NAME: Record<St, string> = { risk: '적자', warn: '이익 얇음', ok: '남음', none: '비용 입력 전', prep: '매출 없음' };
const LV: Record<St, string> = { risk: 'is-risk', warn: 'is-warn', ok: 'is-ok', none: '', prep: '' };
interface Row {
  r: RoyRowLite;
  c: Calc;
  st: St;
  orderWon: number;
}
const stOf = (c: Calc): St => (!c.sales ? 'prep' : !c.fixedKnown ? 'none' : c.profit < 0 ? 'risk' : (c.rate ?? 0) < 0.1 ? 'warn' : 'ok');
const ORDER: St[] = ['risk', 'warn', 'ok', 'none', 'prep'];
const cond = (r: RoyRowLite) => (r.royaltyType === 'RATE' ? `정률 ${r.royaltyValue ?? ''}%` : r.royaltyType === 'FIXED' ? `정액 ${wonS(r.royaltyValue)}` : '로열티 없음');
const pc = (x: number | null) => (x == null ? '—' : `${Math.round(x * 100)}%`);

function useOplData(ym: string) {
  const [rows, setRows] = useState<RoyRowLite[] | null>(null);
  const [sup, setSup] = useState<SupRowLite[]>([]);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    let dead = false;
    setRows(null);
    setErr('');
    Promise.all([
      api<{ rows: RoyRowLite[] }>(`billing/royalty?period=${ym}`),
      api<{ rows: SupRowLite[] }>(`billing/supply?period=${ym}`).catch(() => ({ rows: [] as SupRowLite[] })),
    ])
      .then(([r, s]) => {
        if (dead) return;
        setRows(r.rows);
        setSup(s.rows);
      })
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [ym, again]);
  return { rows, sup, err, retry: () => setAgain((x) => x + 1) };
}

/* ---------- 나눔 막대 한 줄: 재료비 · 로열티 · 운영비 · 이익 (모르면 빗금) ---------- */
function parts(c: Calc) {
  const ops = c.fee + c.util + (c.fixedKnown ? c.labor + c.rent : 0);
  const known = c.food + c.roy + ops;
  const top = Math.max(c.sales, known);
  const out: { k: string; name: string; v: number }[] = [
    { k: 'food', name: '재료비', v: c.food },
    { k: 'roy', name: '로열티', v: c.roy },
    { k: 'ops', name: c.fixedKnown ? '운영비' : '수수료 · 관리비', v: ops },
  ];
  if (c.fixedKnown) {
    if (c.profit > 0) out.push({ k: 'keep', name: '점주 이익', v: c.profit });
  } else if (c.sales > known) out.push({ k: 'unk', name: '인건비 · 임대료 · 이익 (모름)', v: c.sales - known });
  return { out, top };
}
function SplitBar({ c, big }: { c: Calc; big?: boolean }) {
  const { out, top } = parts(c);
  if (!top) return <span className={`tb-acct-sb ${big ? 'is-big' : ''}`} />;
  const lossAt = c.fixedKnown && c.profit < 0 ? (c.sales / top) * 100 : null;
  return (
    <span className={`tb-acct-sb ${big ? 'is-big' : ''}`} role="img" aria-label={out.map((p) => `${p.name} ${man(p.v)}`).join(', ')}>
      {out.map((p) => (p.v > 0 ? <i key={p.k} className={`is-${p.k}`} style={{ width: `${((p.v / top) * 100).toFixed(2)}%` }} /> : null))}
      {lossAt != null ? <b className="tb-acct-sb-x" style={{ left: `${lossAt.toFixed(2)}%` }} /> : null}
    </span>
  );
}
function SplitKey({ unk }: { unk?: boolean }) {
  return (
    <p className="tb-legend tb-acct-sb-k">
      <span>
        <i className="tb-sw is-food" />
        재료비
      </span>
      <span>
        <i className="tb-sw is-roy" />
        로열티 (본사)
      </span>
      <span>
        <i className="tb-sw is-ops" />
        운영비 (인건비 · 임대료 · 관리비 · 수수료)
      </span>
      <span>
        <i className="tb-sw is-keep" />
        점주 이익
      </span>
      {unk ? (
        <span>
          <i className="tb-sw is-unk" />
          아직 모름
        </span>
      ) : null}
    </p>
  );
}

/* ---------- A 매장별 나눔 막대 ---------- */
function SplitList({ R, open }: { R: Row[]; open: (r: Row) => void }) {
  return (
    <>
      <ul className="tb-acct-ol" aria-label="매장별 점주 손익">
        {R.map((x) => (
          <li key={x.r.storeId}>
            <button type="button" className="tb-acct-ol-r" onClick={() => open(x)} aria-label={`${storeShort(x.r.name)} ${ST_NAME[x.st]} · 비용 넣기`}>
              <span className="n">{storeShort(x.r.name)}</span>
              {x.st === 'prep' ? <span className="tb-acct-ol-z">오픈 준비 · 이 달 매출 없음</span> : <SplitBar c={x.c} />}
              <span className={`v ${x.st === 'risk' ? 'tb-down' : ''}`}>
                {x.st === 'prep' ? '' : x.st === 'none' ? <span className="tb-acct-ol-in">비용 넣기</span> : man(x.c.profit)}
              </span>
              <span className="s">{x.c.fixedKnown ? pc(x.c.rate) : ''}</span>
            </button>
          </li>
        ))}
      </ul>
      <SplitKey unk={R.some((x) => x.st === 'none')} />
    </>
  );
}

/* ---------- B 본전선: 매출 막대에 손익분기 눈금 ---------- */
function BeList({ R, open }: { R: Row[]; open: (r: Row) => void }) {
  const L = [...R].sort((a, b) => gapOf(a) - gapOf(b));
  const top = Math.max(1, ...L.map((x) => Math.max(x.c.sales, x.c.fixedKnown ? (x.c.be ?? 0) : 0)));
  const w = (v: number) => `${((Math.max(0, v) / top) * 100).toFixed(2)}%`;
  return (
    <>
      <ul className="tb-acct-ol is-be" aria-label="매장별 매출과 손익분기 매출">
        {L.map((x) => {
          const be = x.c.fixedKnown ? x.c.be : null;
          const g = be != null ? x.c.sales - be : null;
          return (
            <li key={x.r.storeId}>
              <button type="button" className="tb-acct-ol-r" onClick={() => open(x)} aria-label={`${storeShort(x.r.name)} 매출 ${man(x.c.sales)}${be != null ? `, 손익분기 ${man(be)}` : ', 비용 입력 전'}`}>
                <span className="n">{storeShort(x.r.name)}</span>
                {x.st === 'prep' ? (
                  <span className="tb-acct-ol-z">오픈 준비 · 이 달 매출 없음</span>
                ) : (
                  <span className="tb-acct-be2">
                    {be == null ? (
                      <i className="is-unk" style={{ width: w(x.c.sales) }} />
                    ) : (
                      <>
                        <i className="is-base" style={{ width: w(Math.min(x.c.sales, be)) }} />
                        {x.c.sales > be ? <i className="is-over" style={{ left: w(be), width: w(x.c.sales - be) }} /> : null}
                        {x.c.sales < be ? <i className="is-short" style={{ left: w(x.c.sales), width: w(be - x.c.sales) }} /> : null}
                        <u style={{ left: w(be) }} />
                      </>
                    )}
                  </span>
                )}
                <span className={`v ${g != null && g < 0 ? 'tb-down' : ''}`}>
                  {x.st === 'prep' ? '' : g == null ? <span className="tb-acct-ol-in">비용 넣기</span> : `${g >= 0 ? '+' : '−'}${man(Math.abs(g))}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="tb-legend tb-acct-sb-k">
        <span>
          <i className="tb-sw tb-acct-sw-base" />
          본전까지 매출
        </span>
        <span>
          <i className="tb-sw is-keep" />
          본전 넘은 매출
        </span>
        {L.some((x) => x.c.fixedKnown && x.c.be != null && x.c.sales < x.c.be) ? (
          <span>
            <i className="tb-sw tb-acct-sw-short" />
            본전까지 모자란 매출
          </span>
        ) : null}
        {L.some((x) => x.st === 'none') ? (
          <span>
            <i className="tb-sw tb-acct-sw-unk" />
            비용 입력 전 매출
          </span>
        ) : null}
        <span>
          <i className="tb-acct-sw-tick" />
          손익분기 매출
        </span>
      </p>
    </>
  );
}
/** 본전 선에서 떨어진 만큼(만원). 비용 입력 전 · 매출 없음은 뒤로 */
const gapOf = (x: Row) => (x.st === 'prep' ? 1e12 : x.c.fixedKnown && x.c.be != null ? x.c.sales - x.c.be : 1e9 - x.c.sales);

/* ---------- C 평균 매장 한 곳 ---------- */
function AvgStore({ R }: { R: Row[] }) {
  const K = R.filter((x) => x.c.fixedKnown && x.c.sales);
  if (!K.length) return <p className="tb-empty">인건비 · 임대료를 넣은 매장이 아직 없어요. 매장 줄을 눌러 넣어 주세요.</p>;
  const avg = (f: (c: Calc) => number) => sumOf(K.map((x) => f(x.c))) / K.length;
  const sales = avg((c) => c.sales);
  const L: [string, string, number][] = [
    ['food', '재료비', avg((c) => c.food)],
    ['roy', '로열티', avg((c) => c.roy)],
    ['ops', '인건비', avg((c) => c.labor)],
    ['ops', '임대료', avg((c) => c.rent)],
    ['ops', '관리비 등', avg((c) => c.util)],
    ['ops', '카드 수수료', avg((c) => c.fee)],
  ];
  const keep = sales - sumOf(L.map((x) => x[2]));
  const c0 = K[0].c;
  const fake: Calc = { ...c0, sales, food: L[0][2], roy: L[1][2], labor: L[2][2], rent: L[3][2], util: L[4][2], fee: L[5][2], profit: keep, fixedKnown: true, rate: sales ? keep / sales : null };
  return (
    <div className="tb-acct-avg">
      <p className="tb-acct-avg-h">
        {K.length}곳 평균 매출 <b>{man(sales)}</b> 중 점주에게 <b className={keep < 0 ? 'tb-down' : 'tb-up'}>{man(keep)}</b> 남아요
      </p>
      <SplitBar c={fake} big />
      <ul>
        {L.map(([k, n, v]) => (
          <li key={n}>
            <i className={`tb-sw is-${k}`} />
            <span className="n">{n}</span>
            <b>{man(v)}</b>
            <span className="s">{sales ? `${Math.round((v / sales) * 100)}%` : ''}</span>
          </li>
        ))}
        <li className="is-keep">
          <i className="tb-sw is-keep" />
          <span className="n">점주 이익</span>
          <b className={keep < 0 ? 'tb-down' : ''}>{man(keep)}</b>
          <span className="s">{sales ? `${Math.round((keep / sales) * 100)}%` : ''}</span>
        </li>
      </ul>
      <p className="tb-acct-avg-f">인건비 · 임대료를 넣은 {K.length}곳 평균이에요. 매출 1만 원이 들어오면 점주에게 {fmt(Math.round((keep / (sales || 1)) * 10000))}원이 남아요.</p>
    </div>
  );
}

/* ---------- ① 윗부분 왼쪽 ---------- */
function OplK({ R, ym }: { R: Row[]; ym: string }) {
  const K = R.filter((x) => x.c.fixedKnown && x.c.sales);
  const avgP = K.length ? sumOf(K.map((x) => x.c.profit)) / K.length : null;
  const rate = K.length ? sumOf(K.map((x) => x.c.profit)) / (sumOf(K.map((x) => x.c.sales)) || 1) : null;
  const cnt = Object.fromEntries(ORDER.map((s) => [s, R.filter((x) => x.st === s).length])) as Record<St, number>;
  const low = [...K].sort((a, b) => (a.c.rate ?? 0) - (b.c.rate ?? 0))[0];
  const S = R.filter((x) => x.c.sales);
  const live = ym === ymNow();
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">{mLabel(ym)} 점주 한 곳 평균 이익</p>
      <p className={`tb-hero-v ${avgP != null && avgP < 0 ? 'tb-acct-loss' : ''}`}>{avgP == null ? '—' : <Won v={avgP} />}</p>
      <p className="tb-hero-d">
        <span>{K.length ? `비용을 넣은 ${K.length}곳 기준 · 매출 대비 ${pc(rate)}${live ? ' · 이번 달은 진행 중' : ''}` : '인건비 · 임대료를 넣으면 이익이 나와요'}</span>
      </p>
      <div className="tb-lvbar" role="img" aria-label={ORDER.map((s) => `${ST_NAME[s]} ${cnt[s]}곳`).join(', ')}>
        {ORDER.map((s) => (cnt[s] ? <i key={s} className={`${LV[s]} ${s === 'prep' ? 'tb-acct-lv-prep' : ''}`} style={{ flexGrow: cnt[s] }} /> : null))}
      </div>
      <p className="tb-lvbar-l">
        {ORDER.filter((s) => cnt[s]).map((s) => (
          <span key={s}>
            <i className={`${LV[s]} ${s === 'prep' ? 'tb-acct-lv-prep' : ''}`} />
            {ST_NAME[s]} {cnt[s]}
          </span>
        ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>이익률 가장 낮은 곳</dt>
          <dd>
            {low ? (
              <>
                <span>{storeShort(low.r.name)}</span>
                {pc(low.c.rate)}
              </>
            ) : (
              '—'
            )}
          </dd>
        </div>
        <div>
          <dt>본전 못 넘은 곳</dt>
          <dd className={cnt.risk ? 'tb-down' : ''}>{cnt.risk}곳</dd>
        </div>
        <div>
          <dt>비용 입력 전</dt>
          <dd>{cnt.none}곳</dd>
        </div>
        <div>
          <dt>가맹점 평균 매출</dt>
          <dd>
            <span>{S.length}곳</span>
            {man(S.length ? sumOf(S.map((x) => x.c.sales)) / S.length : 0)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- ② 매장 창: 인건비 · 임대료 · 관리비를 넣으면 바로 계산 ---------- */
function StoreDlg({ x, fix, onSave, onClose }: { x: Row; fix: Fix; onSave: (f: Fix) => void; onClose: () => void }) {
  const s = (n?: number) => (n == null ? '' : String(n));
  const [v, setV] = useState({ labor: s(fix.labor), rent: s(fix.rent), util: s(fix.util) });
  const f: Fix = {};
  if (v.labor !== '') f.labor = Number(v.labor);
  if (v.rent !== '') f.rent = Number(v.rent);
  if (v.util !== '') f.util = Number(v.util);
  const c = oplCalc(x.r, x.orderWon, f);
  // 값이 null 이면 아직 모르는 것 ('—' 로 적는다. 0만으로 적으면 0원으로 읽힌다)
  const L: [string, number | null, string][] = [
    ['재료비', c.food, `발주 ${man(c.order)} + 제때 밖 재료(매출 ${ST0.other}%)`],
    ['로열티', c.roy, cond(x.r)],
    ['카드 수수료', c.fee, `매출 ${ST0.card}%`],
    ['인건비', f.labor == null ? null : c.labor, f.labor == null ? '아직 모름' : ''],
    ['임대료', f.rent == null ? null : c.rent, f.rent == null ? '아직 모름' : ''],
    ['관리비 등', c.util, f.util == null ? '비워서 매출의 5%' : ''],
  ];
  const fld = (k: keyof typeof v, label: string, ph: string) => (
    <label className="tb-acct-f">
      <span>{label}</span>
      <span className="f">
        <input className="tb-in" inputMode="numeric" placeholder={ph} value={v[k]} onChange={(e) => setV({ ...v, [k]: digits(e.target.value) })} />
        <em>만원</em>
      </span>
    </label>
  );
  return (
    <AcctDialog
      title={`${storeShort(x.r.name)} 점주 손익`}
      sub={`매출 ${man(c.sales)} · ${cond(x.r)} · 점주가 알려준 값을 넣어요`}
      onClose={onClose}
      foot={
        <>
          <button type="button" className="tb-btn" onClick={onClose}>
            닫기
          </button>
          <button type="button" className="tb-btn tb-btn-pri" onClick={() => onSave(f)}>
            저장
          </button>
        </>
      }
    >
      <div className="tb-acct-fields is-3">
        {fld('labor', '월 인건비', '입력')}
        {fld('rent', '월 임대료', '입력')}
        {fld('util', '관리비 등', String(Math.round(c.sales * 0.05)))}
      </div>
      <div className="tb-acct-dres">
        <p className="l">점주 이익</p>
        <p className={`v ${c.fixedKnown && c.profit < 0 ? 'tb-down' : ''}`}>{c.fixedKnown ? <Won v={c.profit} /> : '—'}</p>
        <p className="d">
          {c.fixedKnown
            ? `매출 대비 ${pc(c.rate)} · 손익분기 매출 ${c.be ? man(c.be) : '—'}${c.be && c.sales < c.be ? ` (${man(c.be - c.sales)} 모자라요)` : ''}`
            : '인건비와 임대료를 둘 다 넣으면 이익과 손익분기 매출이 나와요'}
        </p>
        <SplitBar c={c} big />
      </div>
      <ul className="tb-acct-dl">
        <li>
          <span className="n">매출</span>
          <b>{man(c.sales)}</b>
        </li>
        {L.map(([n, val, note]) => (
          <li key={n}>
            <span className="n">
              − {n}
              {note ? <em>{note}</em> : null}
            </span>
            <b className={val == null ? 'tb-acct-off' : ''}>{val == null ? '—' : man(val)}</b>
          </li>
        ))}
        <li className="is-sum">
          <span className="n">= 점주 이익</span>
          <b className={c.fixedKnown && c.profit < 0 ? 'tb-down' : ''}>{c.fixedKnown ? man(c.profit) : '—'}</b>
        </li>
      </ul>
    </AcctDialog>
  );
}

/* ---------- ③ 표로 보기 (옛 표: 칸 안에서 바로 고친다) ---------- */
function OplTable({ R, opl, setFix }: { R: Row[]; opl: Record<string, Fix>; setFix: (id: string, k: keyof Fix, v: string) => void }) {
  const E = (id: string, k: keyof Fix, v: number | undefined, ph: string, name: string) => (
    <input
      className="tb-in tb-acct-cell"
      inputMode="numeric"
      defaultValue={v ?? ''}
      key={`${id}${k}${v ?? ''}`}
      placeholder={ph}
      aria-label={name}
      onBlur={(e) => setFix(id, k, e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
  return (
    <div className="tb-tw">
      <table className="tb-table tb-acct-otb">
        <thead>
          <tr>
            <th className="l">매장</th>
            <th>매출</th>
            <th>재료비</th>
            <th>로열티</th>
            <th>카드 · 배달 수수료</th>
            <th>인건비</th>
            <th>임대료</th>
            <th>관리비 등</th>
            <th>점주 이익</th>
            <th>손익분기 매출</th>
          </tr>
        </thead>
        <tbody>
          {R.map(({ r, c }) => {
            const f = opl[r.storeId] ?? {};
            const nm = storeShort(r.name);
            return (
              <tr key={r.storeId}>
                <td className="l">{nm}</td>
                <td>{fmt(Math.round(c.sales))}</td>
                <td>{fmt(Math.round(c.food))}</td>
                <td>{fmt(Math.round(c.roy))}</td>
                <td>{fmt(Math.round(c.fee))}</td>
                <td>{E(r.storeId, 'labor', f.labor, '입력', `${nm} 인건비`)}</td>
                <td>{E(r.storeId, 'rent', f.rent, '입력', `${nm} 임대료`)}</td>
                <td>{E(r.storeId, 'util', f.util, String(Math.round(c.sales * 0.05)), `${nm} 관리비 등`)}</td>
                <td className={c.fixedKnown ? (c.profit < 0 ? 'tb-down' : '') : 'tb-acct-off'}>
                  {c.fixedKnown ? fmt(Math.round(c.profit)) : '—'}
                  {c.fixedKnown && c.rate != null ? <em>{Math.round(c.rate * 100)}%</em> : null}
                </td>
                <td>
                  {c.fixedKnown && c.be ? fmt(Math.round(c.be)) : '—'}
                  {c.fixedKnown && c.be && c.sales < c.be ? <em className="tb-down">미달</em> : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* ---------- ④ 가맹 상담용 수익 계산기 (옛 계산 그대로: 재료비 33% · 로열티 2.2% · 수수료 3% · 관리비 5%) ---------- */
function OwnerCalc({ R, ym }: { R: Row[]; ym: string }) {
  const [sim, setSim] = useLocal('oplSim', { sales: 3000, rent: 300, labor: 700, invest: 8160, py: 20 });
  const food = sim.sales * 0.33;
  const roy = sim.sales * 0.022;
  const fee = sim.sales * 0.03;
  const util = sim.sales * 0.05;
  const profit = sim.sales - food - roy - fee - sim.rent - sim.labor - util;
  const payback = profit > 0 ? sim.invest / profit : null;
  const withSales = R.filter((x) => x.c.sales);
  const fake = { sales: sim.sales, food, roy, fee, util, labor: sim.labor, rent: sim.rent, profit, fixedKnown: true } as Calc;
  const F: [keyof typeof sim, string, string][] = [
    ['sales', '예상 월매출', '만원'],
    ['rent', '월 임대료', '만원'],
    ['labor', '월 인건비', '만원'],
    ['invest', '창업 비용 (임차 보증금 제외)', '만원'],
    ['py', '평수', '평'],
  ];
  return (
    <TbPanel title="가맹 상담용 수익 계산기" note="예비 점주에게 보여 주기 · 값은 서버에 저장돼요">
      <div className="tb-acct-calc">
        <div className="tb-acct-fields is-col">
          {F.map(([k, l, u]) => (
            <label key={k} className="tb-acct-f">
              <span>{l}</span>
              <span className="f">
                <input
                  className="tb-in"
                  inputMode="numeric"
                  aria-label={`${l} (${u})`}
                  value={fmt(sim[k])}
                  onChange={(e) => setSim({ ...sim, [k]: Number(digits(e.target.value)) || 0 })}
                />
                <em>{u}</em>
              </span>
            </label>
          ))}
        </div>
        <div className="tb-acct-calc-r">
          <p className="l">예상 월 이익</p>
          <p className={`v ${profit < 0 ? 'tb-down' : ''}`}>
            <Won v={profit} />
          </p>
          <p className="d">{sim.sales ? `매출 대비 ${Math.round((profit / sim.sales) * 100)}%` : '예상 월매출을 넣어 주세요'}</p>
          <SplitBar c={fake} big />
          <SplitKey />
          <dl className="tb-kv">
            <div>
              <dt>투자금 회수</dt>
              <dd>
                <span>창업 비용 ÷ 월 이익</span>
                {payback ? (payback < 12 ? `${Math.round(payback)}개월` : `${Math.round((payback / 12) * 10) / 10}년`) : '—'}
              </dd>
            </div>
            <div>
              <dt>평당 월매출</dt>
              <dd>{sim.py ? man(sim.sales / sim.py) : '—'}</dd>
            </div>
            <div>
              <dt>우리 가맹점 평균</dt>
              <dd>
                <span>{mLabel(ym)} 실매출</span>
                {man(sumOf(R.map((x) => x.c.sales)) / (withSales.length || 1))}
              </dd>
            </div>
          </dl>
        </div>
      </div>
      <p className="tb-foot">
        재료비 33%(브랜드 발주 평균 + 제때 밖 재료), 로열티 2.2%, 카드 · 배달 수수료 3%, 관리비 5%로 계산했어요. 예상 매출은 추정이라 실제와 다를 수 있다고 꼭 안내해 주세요. 예상 매출을 서면으로 주면 근거 자료를 함께 보관해야 해요.
      </p>
    </TbPanel>
  );
}

export function OplN() {
  const base = addYm(ymNow(), -1);
  const [ym, setYm] = useState(base);
  const { rows, sup, err, retry } = useOplData(ym);
  const [opl, setOpl] = useLocal<Record<string, Fix>>('opl', {});
  const [sel, setSel] = useState<string | null>(null);
  const [tbl, setTbl] = useState(false);
  const v = useOption('acct_opl');
  const cur = ymNow();

  const ctl = (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" nextOff={ym >= cur} onPrev={() => setYm(addYm(ym, -1))} onNext={() => ym < cur && setYm(addYm(ym, 1))}>
        {ymLabel(ym)}
      </TbStepper>
      {ym !== base ? (
        <button type="button" className="tb-btn" onClick={() => setYm(base)}>
          {mLabel(base)}로 돌아가기
        </button>
      ) : null}
    </div>
  );
  if (err)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctErr what="점주 손익" msg={err} retry={retry} />
      </div>
    );
  if (!rows)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctSk label="점주 손익을 불러오는 중" />
      </div>
    );

  const R: Row[] = rows
    .map((r) => {
      const s = sup.find((x) => x.storeId === r.storeId);
      const orderWon = s ? s.amount + s.jetteAmount : 0;
      const c = oplCalc(r, orderWon, opl[r.storeId] ?? {});
      return { r, c, st: stOf(c), orderWon };
    })
    .sort((a, b) => ORDER.indexOf(a.st) - ORDER.indexOf(b.st) || (a.st === 'none' ? b.c.sales - a.c.sales : (a.c.rate ?? 0) - (b.c.rate ?? 0)));
  const setFix = (id: string, k: keyof Fix, val: string) => {
    const now = { ...(opl[id] ?? {}) };
    const x = digits(val);
    if (x === '') delete now[k];
    else now[k] = Number(x);
    setOpl({ ...opl, [id]: now });
  };
  const save = (id: string, f: Fix) => {
    setOpl({ ...opl, [id]: f });
    setSel(null);
    toast('점주 비용을 저장했어요');
  };
  const open = (x: Row) => setSel(x.r.storeId);
  const selRow = R.find((x) => x.r.storeId === sel);

  if (!R.length)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <TbPanel title="점주 손익">
          <p className="tb-empty">가맹점이 없어요</p>
        </TbPanel>
      </div>
    );

  const head = (t: string, d: string) => (
    <header className="tb-sec-h">
      <h2>{t}</h2>
      <p>{d}</p>
    </header>
  );
  return (
    <div className="tb-stack tb-acct-n">
      {ctl}
      <TbPanel className="tb-hero tb-acct-hero">
        <OplK R={R} ym={ym} />
        <div className="tb-hero-c">
          {v === 'b' ? (
            <>
              {head('본전에서 얼마나 떨어졌나', '막대 = 매출 · 눈금 = 손익분기 매출 · 본전에 가까운 곳부터 · 누르면 비용 넣기')}
              <BeList R={R} open={open} />
            </>
          ) : v === 'c' ? (
            <>
              {head('평균 매장 한 곳의 한 달', '매출이 어디로 나가고 점주에게 얼마 남나')}
              <AvgStore R={R} />
            </>
          ) : (
            <>
              {head('매장마다 매출이 어디로 가나', '이익률 낮은 곳부터 · 누르면 비용 넣기')}
              <SplitList R={R} open={open} />
            </>
          )}
        </div>
      </TbPanel>
      {v === 'c' ? (
        <TbPanel title="매장마다 매출이 어디로 가나" note="이익률 낮은 곳부터 · 누르면 비용 넣기">
          <SplitList R={R} open={open} />
        </TbPanel>
      ) : null}
      <TbPanel title="매장별 숫자" note="만원 · 칸을 눌러 바로 고쳐요">
        {tbl ? <OplTable R={R} opl={opl} setFix={setFix} /> : <p className="tb-acct-hint">매출 · 재료비 · 로열티 · 수수료 · 인건비 · 임대료 · 관리비 · 점주 이익 · 손익분기 매출을 매장마다 표로 봐요.</p>}
        <button type="button" className={`tb-more ${tbl ? 'is-open' : ''}`} aria-expanded={tbl} onClick={() => setTbl((x) => !x)}>
          {tbl ? '표 접기' : '표로 보기'}
          <Icon name="chevD" size={16} />
        </button>
      </TbPanel>
      <OwnerCalc R={R} ym={ym} />
      <p className="tb-foot">
        재료비 = 제때 발주 + 제때 밖 재료(주류 · 채소 등, 매출의 {ST0.other}%) · 로열티 = 계약 요율 · 수수료 = 카드 1.5% + 배달 매출 × 25% · 관리비 등은 비우면 매출의 5%로 계산해요. 점주가 알려준 인건비 · 임대료를 넣으면 손익분기 매출(이만큼 팔아야 본전)까지 나와요. 입력값은 서버에 저장돼 다른 기기에서도 보여요.
      </p>
      {selRow ? <StoreDlg x={selRow} fix={opl[selRow.r.storeId] ?? {}} onSave={(f) => save(selRow.r.storeId, f)} onClose={() => setSel(null)} /> : null}
    </div>
  );
}
