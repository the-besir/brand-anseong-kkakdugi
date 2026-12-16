'use client';

import { toast } from '@the-besir/ui';
import { addYm, costRows, dtLabel, fmt, man, pctS, storeOrder, sum, ymNow, type MenuResp, type SalesData, type SetSub, type Sub } from './sales-data';
import { K } from './ui';

/* ===================== 메뉴 판매 (기존 salesMenu · POS 상품별 매출) ===================== */

/** 기존 ST.menu.R 한 줄 (a = 만원) */
export interface MR { ym: string; st: string; g: string; m: string; ch: string; t: string; q: number; a: number }
export interface MenuModel { R: MR[]; months: string[]; stores: string[] }

const CH: Record<string, string> = { hall: '홀', lunch: '점심', takeout: '포장', delivery: '배달' };
const memo = new WeakMap<MenuResp, { key: string; m: MenuModel }>();

/** 서버 메뉴 판매 → 기존 ST.menu 모양. 불러오는 중 undefined, 실패 null */
export function menuModel(data: SalesData): MenuModel | null | undefined {
  const r = data.menu();
  if (!r) return r;
  const key = (data.stores || []).map((s) => s.id).join();
  const hit = memo.get(r);
  if (hit && hit.key === key) return hit.m;
  const it = new Map(r.items.map((i) => [i.id, i]));
  const R: MR[] = r.rows.map((x) => {
    const i = it.get(x.menuId);
    return { ym: x.month, st: data.nameOf(x.storeId), g: i?.group || '기타', m: i?.name || '', ch: CH[x.channel] || x.channel, t: x.taste || '', q: x.qty, a: x.amount / 10_000 };
  });
  const m: MenuModel = { R, months: [...new Set(R.map((x) => x.ym))].sort(), stores: storeOrder(data.stores, R.map((x) => x.st)) };
  memo.set(r, { key, m });
  return m;
}

const MENU_SKIP = ['옵션(0원)', '리뷰이벤트', '배달료', '기타'];
const MENU_KEY = ['쭈꾸미철판', '쭈꾸미삼겹', '쭈꾸미우삼겹', '쭈꾸미새우', '깍두기볶음밥', '계란찜', '주먹밥', '왕새우튀김', '모듬튀김', '우동사리', '치즈사리', '소주', '맥주', '음료'];
const MENU_GROUPS = ['메인(쭈꾸미)', '볶음밥', '사이드', '추가·사리', '주류', '음료'];

type F = (x: MR) => boolean;
const A = (arr: MR[], f: F) => { let s = 0; for (const x of arr) if (f(x)) s += x.a; return s; };
const Q = (arr: MR[], f: F) => { let s = 0; for (const x of arr) if (f(x)) s += x.q; return s; };
const all1 = () => true;

export function SalesMenu({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const M = menuModel(data);
  if (M === null)
    return (
      <div className="card">
        <div className="empty">
          메뉴 데이터를 읽지 못했어요: 서버 응답 오류
          <br />
          <button className="btn sm" style={{ marginTop: 8 }} onClick={() => data.reload('menu')}>다시 시도</button>
        </div>
      </div>
    );
  if (!M) return <div className="card"><div className="empty">메뉴 판매 데이터를 불러오는 중…</div></div>;
  const months = M.months;
  if (!months.length) return <div className="card"><div className="empty">메뉴 판매 데이터가 아직 없어요</div></div>;
  const cur = ymNow();
  const def = months.filter((x) => x < cur).pop() || months[months.length - 1];
  const ym = months.includes(sub.menuYm as string) ? (sub.menuYm as string) : def;
  const st = (sub.menuSt as string) || '전체';
  const pym = addYm(ym, -12);
  const inS = (x: MR) => st === '전체' || x.st === st;
  const rs = M.R.filter((x) => x.ym === ym && inS(x)), ps = M.R.filter((x) => x.ym === pym && inS(x));
  const tot = A(rs, all1), ptot = A(ps, all1);
  // 전년 비교는 두 기간 모두 데이터가 있는 매장끼리만
  const cmpS = new Set(ps.map((x) => x.st)), rsC = rs.filter((x) => cmpS.has(x.st)), totC = A(rsC, all1);
  const cmpNote = rsC.length < rs.length && ps.length ? ' · 같은 매장끼리 비교' : '';
  const mainQ = Q(rs, (x) => x.g === '메인(쭈꾸미)'), fr = Q(rs, (x) => x.g === '볶음밥');
  const deliv = A(rs, (x) => x.ch === '배달'), alc = A(rs, (x) => x.g === '주류');
  const partial = ym === cur;

  const gmax = Math.max(1, ...MENU_GROUPS.map((g) => A(rs, (x) => x.g === g)));
  const by: Record<string, { q: number; a: number }> = {};
  rs.filter((x) => !MENU_SKIP.includes(x.g)).forEach((x) => { const o = by[x.m] || (by[x.m] = { q: 0, a: 0 }); o.q += x.q; o.a += x.a; });
  const pby: Record<string, number> = {};
  ps.filter((x) => !MENU_SKIP.includes(x.g)).forEach((x) => { pby[x.m] = (pby[x.m] || 0) + x.q; });
  const byC: Record<string, number> = {};
  rsC.filter((x) => !MENU_SKIP.includes(x.g)).forEach((x) => { byC[x.m] = (byC[x.m] || 0) + x.q; });
  const top = Object.entries(by).sort((a, b) => b[1].a - a[1].a).slice(0, 15);
  const tmax = Math.max(1, ...top.map((t) => t[1].a));
  const chs = ['홀', '배달', '포장', '점심'].map((c) => [c, A(rs, (x) => x.ch === c)] as [string, number]);
  const tastes = ['보통맛', '순한맛', '매운맛'].map((t) => [t, Q(rs, (x) => x.t === t)] as [string, number]);
  const tq = sum(tastes.map((t) => t[1]));
  const ss = M.stores;
  const all = M.R.filter((x) => x.ym === ym);
  const sq = (s: string, f: F) => Q(all, (x) => x.st === s && f(x)), sa = (s: string, f: F) => A(all, (x) => x.st === s && f(x));
  const last12 = months.filter((m) => m <= ym).slice(-12);
  const RS = M.R.filter(inS);
  const mt = last12.map((m) => A(RS, (x) => x.ym === m));
  const mmax = Math.max(1, ...mt);

  // 전체 보기 = 매장 비교 / 매장 보기 = 브랜드 평균과 비교
  const met = (rows: MR[]) => {
    const t = A(rows, all1), mq = Q(rows, (x) => x.g === '메인(쭈꾸미)');
    const r = (f: F) => (t ? A(rows, f) / t : null);
    return {
      t, mq, fr: mq ? Q(rows, (x) => x.g === '볶음밥') / mq : null,
      side: r((x) => x.g === '사이드'), add: r((x) => x.g === '추가·사리'), alc: r((x) => x.g === '주류'),
      dlv: r((x) => x.ch === '배달'), pack: r((x) => x.ch === '포장'), lunch: r((x) => x.ch === '점심'),
    };
  };
  type Met = ReturnType<typeof met>;
  const BM = met(all);
  const pymM = addYm(ym, -1);
  const SR = ss
    .map((s) => {
      const m = met(all.filter((x) => x.st === s));
      const pt = A(M.R.filter((x) => x.ym === pymM && x.st === s), all1);
      return { s, m, mom: pt && !partial ? m.t / pt - 1 : null };
    })
    .filter((x) => x.m.t > 0)
    .sort((a, b) => b.m.t - a.m.t);
  const P = (v: number | null | undefined) => (v == null ? '—' : Math.round(v * 100) + '%');
  const CR = costRows(data, ym);
  const cmpCell = (k: string, v: number | null, b: number | null, good: boolean) => {
    if (v == null) return <td key={k} className="n mut">—</td>;
    const d = b == null ? 0 : v - b;
    const c = Math.abs(d) < 0.02 ? '' : (d > 0) === good ? 'grn' : 'red';
    return <td key={k} className="n"><span className={c}>{P(v)}</span></td>;
  };
  const cols: [string, keyof Met, boolean | null][] = [['볶음밥 주문률', 'fr', true], ['사이드 비중', 'side', true], ['추가·사리 비중', 'add', true], ['주류 비중', 'alc', true], ['배달 비중', 'dlv', null], ['점심 비중', 'lunch', null]];

  const compare =
    st === '전체' ? (
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>매장별 비교 <span className="r xs mut">{Number(ym.slice(5))}월 · 매장을 누르면 그 매장 화면으로 · 초록/빨강 = 브랜드 전체보다 높음/낮음</span></h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>순위</th><th>매장</th><th className="n">메뉴 매출</th><th className="n">비중</th><th className="n">전월 대비</th>
                {cols.map((c) => <th key={c[1]} className="n">{c[0]}</th>)}
                <th className="n">발주 / 매출</th>
              </tr>
              {SR.map((r, i) => {
                const cr = CR.rows.find((q) => q.s.name === r.s);
                return (
                  <tr key={r.s} style={{ cursor: 'pointer' }} onClick={() => set({ menuSt: r.s })}>
                    <td>{i + 1}</td>
                    <td><b>{r.s}</b></td>
                    <td className="n"><b>{man(Math.round(r.m.t))}</b></td>
                    <td className="n">{P(tot ? r.m.t / tot : null)}</td>
                    <td className="n">{r.mom == null ? <span className="mut">—</span> : <span className={r.mom >= 0 ? 'grn' : 'red'}>{pctS(r.mom)}</span>}</td>
                    {cols.map((c) => (c[2] == null ? <td key={c[1]} className="n">{P(r.m[c[1]])}</td> : cmpCell(c[1], r.m[c[1]], BM[c[1]], c[2])))}
                    <td className="n">{cr && cr.ratio != null ? <b className={cr.ratio > 0.45 ? 'red' : cr.ratio < 0.3 ? 'grn' : ''}>{P(cr.ratio)}</b> : '—'}</td>
                  </tr>
                );
              })}
              <tr>
                <td></td><td><b>브랜드 전체</b></td><td className="n"><b>{man(Math.round(BM.t))}</b></td><td className="n">100%</td><td></td>
                {cols.map((c) => <td key={c[1]} className="n"><b>{P(BM[c[1]])}</b></td>)}
                <td className="n"><b>{(() => { const s1 = sum(CR.rows.map((q) => q.sales)), c1 = sum(CR.rows.map((q) => q.cost)); return s1 ? P(c1 / s1) : '—'; })()}</b></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>발주 / 매출 = 제때 발주(부가세 포함) ÷ POS 매출 · 자세한 손익은 물류 · 발주 › 월 발주 현황</div>
      </div>
    ) : (() => {
      const me = SR.find((r) => r.s === st);
      if (!me) return null;
      const rk = SR.indexOf(me) + 1;
      const row = (n: string, v: number | null, b: number | null, good: boolean | null) => {
        const d = v == null || b == null ? null : v - b;
        const c = d == null || Math.abs(d) < 0.02 || good == null ? 'mut' : (d > 0) === good ? 'grn' : 'red';
        return (
          <div key={n} className="row" style={{ padding: '6px 0', borderBottom: '1px solid var(--line)' }}>
            <span className="sm" style={{ width: 120 }}>{n}</span>
            <b style={{ width: 70, textAlign: 'right' }}>{P(v)}</b>
            <span className="xs mut" style={{ width: 120, textAlign: 'right' }}>브랜드 전체 {P(b)}</span>
            <span className={'xs ' + c} style={{ width: 80, textAlign: 'right' }}>{d == null ? '' : (d >= 0 ? '+' : '') + Math.round(d * 100) + '%p'}</span>
            <div className="hbar grow" style={{ marginLeft: 12 }}><i style={{ width: Math.round((v || 0) * 100) + '%' }}></i></div>
          </div>
        );
      };
      return (
        <div className="card" style={{ marginBottom: 14 }}>
          <h3>{st} · 브랜드 전체와 비교 <span className="r xs mut">{Number(ym.slice(5))}월</span></h3>
          <div className="grid g4" style={{ margin: '6px 0 12px' }}>
            <K l="매출 순위" v={rk + '위 / ' + SR.length + '곳'} s={'브랜드 메뉴 매출의 ' + P(tot && BM.t ? me.m.t / BM.t : null)} />
            <K l="전월 대비" v={me.mom == null ? '—' : pctS(me.mom)} s={partial ? '진행 중인 달' : man(Math.round(me.m.t)) + ' 기준'} />
            <K l="볶음밥 주문률" v={P(me.m.fr)} s={'브랜드 ' + P(BM.fr)} />
            <K l="주류 비중" v={P(me.m.alc)} s={'브랜드 ' + P(BM.alc)} />
          </div>
          {row('볶음밥 주문률', me.m.fr, BM.fr, true)}
          {row('사이드 비중', me.m.side, BM.side, true)}
          {row('추가·사리 비중', me.m.add, BM.add, true)}
          {row('주류 비중', me.m.alc, BM.alc, true)}
          {row('배달 비중', me.m.dlv, BM.dlv, null)}
          {row('포장 비중', me.m.pack, BM.pack, null)}
          {row('점심 비중', me.m.lunch, BM.lunch, null)}
          <div className="xs mut" style={{ marginTop: 8 }}>초록 = 브랜드 전체보다 높음 · 빨강 = 낮음 (볶음밥 · 사이드 · 추가 · 주류는 객단가를 올리는 항목)</div>
        </div>
      );
    })();

  return (
    <>
      <div className="row" style={{ marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
        <select value={ym} onChange={(e) => set({ menuYm: e.target.value })} style={{ width: 'auto' }}>
          {[...months].reverse().map((m) => (
            <option key={m} value={m}>{m.slice(0, 4)}년 {Number(m.slice(5))}월{m === cur ? ' (진행 중)' : ''}</option>
          ))}
        </select>
        <div className="seg seg-scroll">
          {['전체', ...M.stores].map((s) => (
            <button key={s} className={s === st ? 'on' : ''} onClick={() => set({ menuSt: s })}>{s}</button>
          ))}
        </div>
        <span className="grow"></span>
        <span className="xs mut">POS 상품별 매출 (키움포스 · 오케이포스) · {dtLabel(data.menuAt)} 읽음</span>
        <button className="btn sm ghost" onClick={() => { data.reload('menu'); toast('메뉴 데이터를 다시 읽었습니다'); }}>새로고침</button>
      </div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <K l={`${Number(ym.slice(5))}월 메뉴 매출${partial ? ' (진행 중)' : ''}`} v={man(Math.round(tot))} s={`전년 동월 ${partial ? '—' : pctS(ptot ? totC / ptot - 1 : null) + cmpNote}`} />
        <K l="메인(쭈꾸미) 주문" v={fmt(mainQ) + '건'} s={`매출 비중 ${pctS(tot ? A(rs, (x) => x.g === '메인(쭈꾸미)') / tot : null).replace('+', '')}`} />
        <K l="볶음밥 주문률" v={mainQ ? Math.round((fr / mainQ) * 100) + '%' : '—'} s={`볶음밥 ${fmt(fr)}건 / 메인 ${fmt(mainQ)}건`} />
        <K l="배달 · 주류 비중" v={tot ? Math.round((deliv / tot) * 100) + '% · ' + Math.round((alc / tot) * 100) + '%' : '—'} s={`배달 ${man(Math.round(deliv))} · 주류 ${man(Math.round(alc))}`} />
      </div>
      {compare}
      <div className="grid g2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <div className="card">
          <h3>메뉴그룹별 매출 <span className="r xs mut">전년 동월 대비</span></h3>
          {MENU_GROUPS.map((g) => {
            const v = A(rs, (x) => x.g === g), p = A(ps, (x) => x.g === g), vC = A(rsC, (x) => x.g === g);
            return (
              <div key={g} className="row" style={{ padding: '4px 0' }}>
                <span style={{ width: 96 }} className="sm">{g}</span>
                <div className="hbar grow"><i style={{ width: Math.round((v / gmax) * 100) + '%' }}></i></div>
                <b className="sm" style={{ width: 64, textAlign: 'right' }}>{man(Math.round(v))}</b>
                <span className="xs mut" style={{ width: 40, textAlign: 'right' }}>{tot ? Math.round((v / tot) * 100) + '%' : ''}</span>
                <span className={'xs ' + (p && vC < p ? 'red' : 'grn')} style={{ width: 52, textAlign: 'right' }}>{partial ? '' : pctS(p ? vC / p - 1 : null)}</span>
              </div>
            );
          })}
        </div>
        <div className="card">
          <h3>채널별 매출</h3>
          {chs.map(([c, v]) => (
            <div key={c} className="row" style={{ padding: '3px 0' }}>
              <span style={{ width: 52 }} className="sm">{c}</span>
              <div className="hbar grow"><i style={{ width: (tot ? Math.round((v / tot) * 100) : 0) + '%' }}></i></div>
              <b className="sm" style={{ width: 64, textAlign: 'right' }}>{man(Math.round(v))}</b>
              <span className="xs mut" style={{ width: 40, textAlign: 'right' }}>{tot ? Math.round((v / tot) * 100) + '%' : ''}</span>
            </div>
          ))}
          <h3 style={{ marginTop: 16 }}>맛 선택 <span className="r xs mut">맛 옵션을 찍는 매장만</span></h3>
          {tq ? (
            tastes.map(([t, v]) => (
              <div key={t} className="row" style={{ padding: '3px 0' }}>
                <span style={{ width: 52 }} className="sm">{t}</span>
                <div className="hbar grow"><i style={{ width: Math.round((v / tq) * 100) + '%' }}></i></div>
                <span className="sm" style={{ width: 64, textAlign: 'right' }}>{fmt(v)}건</span>
                <span className="xs mut" style={{ width: 40, textAlign: 'right' }}>{Math.round((v / tq) * 100)}%</span>
              </div>
            ))
          ) : (
            <div className="empty">맛 선택 기록 없음</div>
          )}
        </div>
      </div>
      <div style={{ marginTop: 14 }}>
        <div className="card">
          <h3>TOP 15 메뉴 <span className="r xs mut">판매수량 · 매출 · 수량 전년비</span></h3>
          {top.length ? (
            top.map(([n, o], i) => (
              <div key={n} className="row" style={{ padding: '3px 0' }}>
                <span className="xs mut" style={{ width: 18 }}>{i + 1}</span>
                <span style={{ width: 110 }} className="sm">{n}</span>
                <div className="hbar grow"><i style={{ width: Math.round((o.a / tmax) * 100) + '%' }}></i></div>
                <span className="xs mut" style={{ width: 58, textAlign: 'right' }}>{fmt(o.q)}개</span>
                <b className="sm" style={{ width: 62, textAlign: 'right' }}>{man(Math.round(o.a))}</b>
                <span className={'xs ' + (pby[n] && (byC[n] || 0) < pby[n] ? 'red' : 'grn')} style={{ width: 52, textAlign: 'right' }}>{partial ? '' : pctS(pby[n] ? (byC[n] || 0) / pby[n] - 1 : null)}</span>
              </div>
            ))
          ) : (
            <div className="empty">데이터 없음</div>
          )}
        </div>
      </div>
      {st === '전체' ? (
        <div className="card" style={{ marginTop: 14 }}>
          <h3>매장별 판매현황 <span className="r xs mut">{Number(ym.slice(5))}월 · 판매수량</span></h3>
          <div className="tw">
            <table>
              <tbody>
                <tr><th>메뉴</th>{ss.map((s) => <th key={s} className="n">{s}</th>)}<th className="n">합계</th></tr>
                {MENU_KEY.map((mn) => {
                  const v = ss.map((s) => sq(s, (x) => x.m === mn));
                  return (
                    <tr key={mn}>
                      <td>{mn}</td>
                      {v.map((x, i) => <td key={i} className="n">{x ? fmt(x) : <span className="mut">0</span>}</td>)}
                      <td className="n"><b>{fmt(sum(v))}</b></td>
                    </tr>
                  );
                })}
                <tr>
                  <td><b>메뉴 매출</b></td>
                  {ss.map((s) => <td key={s} className="n"><b>{man(Math.round(sa(s, all1)))}</b></td>)}
                  <td className="n"><b>{man(Math.round(sum(ss.map((s) => sa(s, all1)))))}</b></td>
                </tr>
                <tr>
                  <td>볶음밥 주문률</td>
                  {ss.map((s) => { const m = sq(s, (x) => x.g === '메인(쭈꾸미)'); return <td key={s} className="n">{m ? Math.round((sq(s, (x) => x.g === '볶음밥') / m) * 100) + '%' : '—'}</td>; })}
                  <td></td>
                </tr>
                <tr>
                  <td>배달 비중</td>
                  {ss.map((s) => { const t = sa(s, all1); return <td key={s} className="n">{t ? Math.round((sa(s, (x) => x.ch === '배달') / t) * 100) + '%' : '—'}</td>; })}
                  <td></td>
                </tr>
                <tr>
                  <td>주류 비중</td>
                  {ss.map((s) => { const t = sa(s, all1); return <td key={s} className="n">{t ? Math.round((sa(s, (x) => x.g === '주류') / t) * 100) + '%' : '—'}</td>; })}
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      <div className="card" style={{ marginTop: 14 }}>
        <h3>월별 메뉴 매출 추이 <span className="r xs mut">{st} · 최근 {last12.length}개월</span></h3>
        <div className="bars">
          {last12.map((m, i) => (
            <div key={m} className="b" title={m + ' ' + man(Math.round(mt[i]))}>
              <span>{mt[i] >= 10000 ? (mt[i] / 10000).toFixed(2) + '억' : fmt(Math.round(mt[i])) + '만'}</span>
              <i className={m === ym ? 'on' : ''} style={{ height: Math.round((mt[i] / mmax) * 100) + 'px' }}></i>
              <span>{Number(m.slice(5))}월</span>
            </div>
          ))}
        </div>
        <div className="tw" style={{ marginTop: 12 }}>
          <table>
            <tbody>
              <tr><th>판매수량</th>{last12.map((m) => <th key={m} className="n">{m.slice(2).replace('-', '.')}</th>)}</tr>
              {['쭈꾸미철판', '쭈꾸미삼겹', '쭈꾸미우삼겹', '쭈꾸미새우', '깍두기볶음밥', '계란찜', '소주', '맥주'].map((mn) => (
                <tr key={mn}>
                  <td>{mn}</td>
                  {last12.map((m) => <td key={m} className="n">{fmt(Q(RS, (x) => x.ym === m && x.m === mn))}</td>)}
                </tr>
              ))}
              <tr>
                <td>볶음밥 주문률</td>
                {last12.map((m) => {
                  const mq = Q(RS, (x) => x.ym === m && x.g === '메인(쭈꾸미)');
                  return <td key={m} className="n">{mq ? Math.round((Q(RS, (x) => x.ym === m && x.g === '볶음밥') / mq) * 100) + '%' : '—'}</td>;
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <div className="note" style={{ marginTop: 12 }}>
        POS 연동 매장({M.stores.join(' · ')}) 기준이에요. 오케이포스 매장은 POS 기록 시작부터(오창 2025-03, 동탄 2026-04, 본점 2026-07) 들어 있고, 청주지웰시티점은 연동 전이에요. 매장·채널마다 다른 POS 메뉴 이름을 표준 메뉴로 묶었고, 원본은 구글 시트 &apos;메뉴판매_데이터&apos; 탭에 있어요. Aside가 매일 오전 6시에 갱신합니다.
        {partial ? ' 진행 중인 달은 어제까지 합계라 전년 비교를 숨겼어요.' : ''}
      </div>
    </>
  );
}
