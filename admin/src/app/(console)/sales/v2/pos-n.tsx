'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { TbPanel, TbSelect, TbTag, toast, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { addDays, addYm, dow, DOW, today, ymNow, type DayRec, type SalesData, type StoreLite } from '../sales-data';
import { SalesSk } from '../ui';

/* =====================================================================
 * POS 연동 2차: "매장 매출이 빠짐없이 들어오고 있나"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 어제까지 들어온 매장 수(큰 숫자) · POS 업체별 매장 수 · 이번 달 직접 입력
 *      윗부분 오른쪽: 확인할 일(로그인 끊김 · 저장만 한 계정 · 빠진 날 · 직접 입력 · 계정 없음 → 연동 메뉴)
 *   ② 매장별 연결(POS 매장코드는 그 자리에서 고친다) ③ 최근 2주 기록
 *   ④ POS 업체별 가져오는 방법 ⑤ 다른 POS API 연결
 * 상태는 연동 메뉴의 계정 상태(connections)와 일매출 기록(sales/days)으로 정한다.
 * ===================================================================== */

interface Conn {
  kind: string;
  scope: string;
  username: string | null;
  hasPassword: boolean;
  config: Record<string, string>;
  status?: string;
  message?: string | null;
  checkedAt?: string | null;
}
type Lv = 'ok' | 'late' | 'fail' | 'wait' | 'prep' | 'none';
const LV: Record<Lv, [string, string]> = {
  ok: ['들어옴', 'ok'],
  late: ['빠진 날', 'warn'],
  fail: ['연결 끊김', 'risk'],
  wait: ['확인 대기', 'warn'],
  prep: ['오픈 준비', ''],
  none: ['POS 없음', ''],
};
const VENDOR: Record<string, string> = { KIWOOM: '키움포스', OKPOS: '오케이포스' };
const POS_KINDS = ['kiwoom_pos', 'okpos', 'pos_api'];
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

function model(stores: StoreLite[], days: DayRec[], conns: Conn[]) {
  const yday = addDays(today(), -1);
  const span = Array.from({ length: 14 }, (_, i) => addDays(yday, i - 13));
  const monthStart = `${ymNow()}-01`;
  const hq = conns.find((c) => c.kind === 'kiwoom_pos' && c.scope === 'hq');
  const rows = stores
    .filter((s) => s.status !== 'CLOSED' && s.type !== 'PARTNER')
    .map((s) => {
      const own = conns.find((c) => c.scope === s.id && POS_KINDS.includes(c.kind));
      const api = own?.kind === 'pos_api';
      const vendor = api ? (own?.username ?? '다른 POS') : VENDOR[(s.posVendor ?? '').toUpperCase()] ?? null;
      const via = api ? 'API' : own ? '매장 계정' : s.posVendor?.toUpperCase() === 'KIWOOM' && hq ? '본사 계정' : s.posVendor?.toUpperCase() === 'OKPOS' ? '계정 필요' : '—';
      const D = days.filter((d) => d.storeId === s.id);
      const by = new Map(D.map((d) => [d.date, d]));
      const strip = span.map((d) => by.get(d) ?? null);
      const last = D.reduce<DayRec | null>((a, d) => (!a || d.date > a.date ? d : a), null);
      const manual = D.filter((d) => d.date >= monthStart && d.source === 'manual');
      const miss = strip.filter((x) => !x).length;
      const conn = own ?? (s.posVendor?.toUpperCase() === 'KIWOOM' ? hq : undefined);
      let lv: Lv = 'ok';
      if (s.status === 'PREPARING') lv = 'prep';
      else if (!vendor) lv = 'none';
      else if (conn && ['login_failed', 'expired', 'revoked'].includes(conn.status ?? '')) lv = 'fail';
      else if (!last || last.date < yday || miss) lv = conn?.status === 'unchecked' ? 'wait' : 'late';
      else if (conn?.status === 'unchecked') lv = 'wait';
      return { s, vendor, via, conn, last, manual, strip, miss, lv };
    });
  const live = rows.filter((r) => r.lv !== 'prep' && r.lv !== 'none');
  const inY = live.filter((r) => r.last?.date === yday).length;
  const cnt = (lv: Lv) => rows.filter((r) => r.lv === lv).length;
  const byVendor = new Map<string, number>();
  for (const r of live) byVendor.set(r.vendor ?? '', (byVendor.get(r.vendor ?? '') ?? 0) + 1);
  return { yday, span, rows, live, inY, cnt, byVendor, manualDays: live.reduce((a, r) => a + r.manual.length, 0), manualStores: live.filter((r) => r.manual.length).length };
}
type M = ReturnType<typeof model>;
type Row = M['rows'][number];

function Lvl({ lv }: { lv: Lv }) {
  const [l, t] = LV[lv];
  return <span className={`tb-lv ${t ? `is-${t}` : ''}`}>{l}</span>;
}

/* ---------- 윗부분 왼쪽 ---------- */
function PosK({ m }: { m: M }) {
  const bad = m.cnt('fail') + m.cnt('late') + m.cnt('wait');
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">어제({md(m.yday)}) 매출이 들어온 매장</p>
      <p className="tb-hero-v">{m.inY}<span className="tb-u">/ {m.live.length}곳</span></p>
      <p className="tb-hero-d">
        {bad ? <TbTag tone="warn">{bad}곳 확인 필요</TbTag> : <TbTag tone="info">모두 들어왔어요</TbTag>}
        <span>매일 오전 6시에 가져와요</span>
      </p>
      <dl className="tb-kv">
        {[...m.byVendor].map(([v, n]) => (
          <div key={v}>
            <dt>{v}</dt>
            <dd>{n}곳</dd>
          </div>
        ))}
        <div>
          <dt>이번 달 직접 입력</dt>
          <dd><span>{m.manualStores}곳</span>{m.manualDays}일</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 최근 2주 기록 ---------- */
function Strip({ m }: { m: M }) {
  const L = m.rows.filter((r) => r.lv !== 'prep' && r.lv !== 'none');
  return (
    <div className="tb-pstrip" role="table" aria-label="최근 2주 매출 수집 기록">
      <div className="tb-pstrip-r is-h" role="row">
        <span role="columnheader" />
        {m.span.map((d) => (
          <span key={d} role="columnheader" className={dow(d) === 0 || dow(d) === 6 ? 'we' : ''}>
            {Number(d.slice(8))}
            <em>{DOW[dow(d)]}</em>
          </span>
        ))}
      </div>
      {L.map((r) => (
        <div key={r.s.id} className="tb-pstrip-r" role="row">
          <span role="rowheader" className="n">{storeShort(r.s.name)}</span>
          {r.strip.map((x, i) => (
            <span
              key={m.span[i]}
              role="cell"
              className={`c ${!x ? 'is-miss' : x.source === 'manual' ? 'is-man' : ''}`}
              title={`${md(m.span[i])} ${!x ? '기록 없음' : x.source === 'manual' ? `직접 입력${x.note ? ` · ${x.note}` : ''}` : 'POS에서 가져옴'}`}
            >
              <i />
            </span>
          ))}
        </div>
      ))}
      <p className="tb-legend tb-pstrip-k">
        <span><i className="tb-sw tb-pk-ok" />POS에서 가져옴</span>
        <span><i className="tb-sw tb-pk-man" />직접 입력</span>
        <span><i className="tb-sw tb-pk-miss" />기록 없음</span>
      </p>
    </div>
  );
}

/* ---------- 윗부분 오른쪽: 확인할 일 ---------- */
function Todo({ m }: { m: M }) {
  const items: { r: Row; tag: [string, string]; t: string; d: string; fix: 'conn' | 'sales' | null }[] = [];
  for (const r of m.rows) {
    const n = storeShort(r.s.name);
    if (r.lv === 'fail') items.push({ r, tag: ['연결 끊김', 'risk'], t: `${n} · ${r.vendor} 로그인이 풀렸어요`, d: r.conn?.message ?? '연동 메뉴에서 다시 로그인해 주세요', fix: 'conn' });
    else if (r.lv === 'wait') items.push({ r, tag: ['확인 대기', 'warn'], t: `${n} · 계정을 저장만 했어요`, d: '다음 수집 때 연결을 확인해요', fix: 'conn' });
    else if (r.lv === 'late') items.push({ r, tag: ['빠진 날', 'warn'], t: `${n} · 최근 2주 중 ${r.miss}일 기록이 없어요`, d: r.last ? `마지막 기록 ${md(r.last.date)}` : '기록이 없어요', fix: 'sales' });
    if (r.manual.length >= 2) items.push({ r, tag: ['직접 입력', ''], t: `${n} · 이번 달 ${r.manual.length}일을 직접 입력했어요`, d: r.manual.map((x) => x.note).filter(Boolean)[0] ?? 'POS 값과 맞는지 확인해 주세요', fix: 'sales' });
    if (r.via === '계정 필요') items.push({ r, tag: ['계정 없음', 'warn'], t: `${n} · 오케이포스 매장 계정이 없어요`, d: '매장 계정을 연동 메뉴에 넣어야 가져와요', fix: 'conn' });
  }
  const prep = m.rows.filter((r) => r.lv === 'prep');
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>확인할 일</h2>
        <p>{items.length ? `${items.length}건` : '없어요'}</p>
      </header>
      {items.length ? (
        <ul className="tb-ptodo">
          {items.slice(0, 6).map((x, i) => (
            <li key={i}>
              <div>
                <span className={`tb-lv ${x.tag[1] ? `is-${x.tag[1]}` : ''}`}>{x.tag[0]}</span>
                <p className="t">{x.t}</p>
                <p className="d">{x.d}</p>
              </div>
              {x.fix === 'conn' ? <Link className="tb-btn" href="/conn">연동 메뉴</Link> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">모든 매장 매출이 어제까지 POS에서 들어왔어요</p>
      )}
      {prep.length ? <p className="tb-foot">오픈 준비 {prep.map((r) => storeShort(r.s.name)).join(' · ')}은 오픈 후에 연결해요.</p> : null}
    </div>
  );
}

/* ---------- 매장별 연결 ---------- */
function Stores({ m }: { m: M }) {
  return (
    <TbPanel title="매장별 연결" note="POS 매장코드는 칸을 고치고 나오면 저장돼요">
      <div className="tb-pst" role="table" aria-label="매장별 POS 연결">
        <div className="tb-pst-h" role="row">
          <span role="columnheader">매장</span>
          <span role="columnheader">상태</span>
          <span role="columnheader">POS</span>
          <span role="columnheader">받는 방법</span>
          <span role="columnheader">POS 매장코드</span>
          <span role="columnheader" className="r">마지막 기록</span>
          <span role="columnheader" className="r">직접 입력</span>
        </div>
        {m.rows.map((r) => (
          <div key={r.s.id} className="tb-pst-r" role="row">
            <span role="cell" className="n">{storeShort(r.s.name)}</span>
            <span role="cell"><Lvl lv={r.lv} /></span>
            <span role="cell">{r.vendor ?? '—'}</span>
            <span role="cell" className={`s ${r.via === '계정 필요' ? 'is-off' : ''}`}>{r.vendor ? r.via : '—'}</span>
            <span role="cell"><CodeInput s={r.s} /></span>
            <span role="cell" className="v">{r.last ? md(r.last.date) : '—'}</span>
            <span role="cell" className="v">{r.lv === 'prep' ? '—' : r.manual.length ? `${r.manual.length}일` : '없음'}</span>
          </div>
        ))}
      </div>
      <p className="tb-foot">본사 계정 = 본사 키움포스 계정 하나로 여러 매장을 가져와요. 매장 계정 = 매장마다 POS 관리자 계정이 있어야 해요. 계정 · 비밀번호는 <Link className="tb-link" href="/conn">연동 메뉴</Link>에서 바꿔요.</p>
    </TbPanel>
  );
}
function CodeInput({ s }: { s: StoreLite }) {
  const [v, setV] = useState(s.posStoreId || '');
  return (
    <input
      className="tb-in"
      aria-label={`${storeShort(s.name)} POS 매장코드`}
      value={v}
      placeholder="연동 후 입력"
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const x = v.trim();
        if (x === (s.posStoreId || '')) return;
        api(`stores/${s.id}`, { method: 'PATCH', body: { posStoreId: x } })
          .then(() => { s.posStoreId = x; toast('POS 매장코드를 저장했어요'); })
          .catch((er: Error) => toast(er.message));
      }}
    />
  );
}

/* ---------- POS 업체별 가져오는 방법 ---------- */
function Vendors({ m }: { m: M }) {
  const L = (v: string) => m.live.filter((r) => r.vendor === v).map((r) => storeShort(r.s.name));
  const cards: [string, string, string, [string, string][]][] = [
    ['키움포스', '매일 오전 6시 · 오늘 매출은 오전 10시부터 10분마다', '일매출 · 월매출 · 메뉴별 판매를 키움포스 관리자 사이트에서 가져와요.', [['키움포스 관리자', 'https://m.kiwoompaypos.co.kr/login?ReturnUrl=%2fmain']]],
    ['오케이포스', '매일 오전 6시 · 오늘 매출은 20분마다', '일매출 · 메뉴별 판매를 오케이포스 관리자 사이트에서 가져와요. 결제 수단은 남지 않아요.', [['오케이포스 관리자', 'https://kis.okpos.co.kr']]],
  ];
  return (
    <TbPanel title="POS 업체별 가져오는 방법" note="로그인 정보는 수집하는 맥에만 있고 서버에는 저장하지 않아요">
      <div className="tb-pven">
        {cards.map(([v, when, what, links]) => (
          <div key={v} className="tb-pven-c">
            <p className="n">{v}<span>{L(v).length}곳</span></p>
            <p className="w">{when}</p>
            <p className="d">{what}</p>
            <p className="l">{L(v).join(' · ') || '연결된 매장 없음'}</p>
            <p className="a">
              {links.map(([l, h]) => <a key={h} className="tb-btn" href={h} target="_blank" rel="noreferrer">{l}</a>)}
            </p>
          </div>
        ))}
      </div>
    </TbPanel>
  );
}

/* ---------- 다른 POS API 연결 ---------- */
function ApiForm({ stores, conns, setConns }: { stores: StoreLite[]; conns: Conn[]; setConns: (f: (l: Conn[]) => Conn[]) => void }) {
  const saved = conns.filter((c) => c.kind === 'pos_api');
  const [scope, setScope] = useState('');
  const [vendor, setVendor] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = saved.find((c) => c.scope === scope);
  const pick = (id: string) => {
    const c = saved.find((x) => x.scope === id);
    setScope(id);
    setVendor(c?.username ?? '');
    setUrl(c?.config.url ?? '');
    setKey('');
  };
  const save = async () => {
    if (!scope) return toast('매장을 골라 주세요');
    if (!vendor.trim()) return toast('POS 업체를 넣어 주세요');
    if (!/^https?:\/\//.test(url.trim())) return toast('API 주소는 https:// 로 시작해요');
    if (!key && !cur?.hasPassword) return toast('API 키를 넣어 주세요');
    setBusy(true);
    try {
      const c = await api<Conn>('connections', { method: 'PUT', body: { kind: 'pos_api', scope, username: vendor.trim(), password: key || undefined, config: { url: url.trim() } } });
      setConns((l) => [...l.filter((x) => !(x.kind === 'pos_api' && x.scope === scope)), { ...c, kind: 'pos_api', scope, username: vendor.trim(), config: { url: url.trim() }, hasPassword: true }]);
      setKey('');
      toast('저장했어요. API 키는 암호화해 두었어요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const opts: TbOption[] = stores
    .filter((s) => s.status !== 'CLOSED' && s.type !== 'PARTNER')
    .map((s) => ({ value: s.id, label: storeShort(s.name) + (saved.some((c) => c.scope === s.id) ? ' (저장됨)' : '') }));
  return (
    <TbPanel title="다른 POS API 연결" note={saved.length ? `${saved.length}곳 저장됨 · 키움 · 오케이포스가 아닌 매장` : '키움 · 오케이포스가 아닌 매장'}>
      <div className="tb-pform">
        <TbSelect label="매장" value={scope} options={[{ value: '', label: '매장 고르기' }, ...opts]} onChange={pick} searchable />
        <label className="tb-pf">
          <span>POS 업체</span>
          <input className="tb-in" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="예: 포스뱅크, 토스플레이스" />
        </label>
        <label className="tb-pf is-wide">
          <span>API 주소</span>
          <input className="tb-in" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </label>
        <label className="tb-pf">
          <span>API 키</span>
          <input className="tb-in" type="password" autoComplete="new-password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={cur?.hasPassword ? '저장돼 있어요 · 바꿀 때만' : '받으면 입력'} />
        </label>
        <button type="button" className="tb-btn tb-btn-pri" disabled={busy} onClick={() => void save()}>저장</button>
      </div>
      <p className="tb-foot">키는 서버가 암호화해 두고 화면에는 저장 여부만 보여요. 저장한 값은 연동 메뉴의 &apos;다른 POS API&apos;에서도 고칠 수 있어요. 자동 수집은 업체 API 문서를 받은 뒤 붙여요.</p>
    </TbPanel>
  );
}

export function PosN({ data }: { data: SalesData }) {
  const [conns, setConns] = useState<Conn[] | null>(null);
  useEffect(() => {
    api<Conn[]>('connections')
      .then((r) => setConns(r.filter((c) => POS_KINDS.includes(c.kind))))
      .catch(() => setConns([]));
  }, []);
  const ym = ymNow();
  const cur = data.days(ym), prev = data.days(addYm(ym, -1));
  if (!data.stores || conns == null || cur === undefined || prev === undefined) return <SalesSk table label="POS 연결 상태를 불러오는 중" />;
  const m = model(data.stores, [...(prev ?? []), ...(cur ?? [])], conns);
  return (
    <div className="tb-stack tb-sales">
      <TbPanel className="tb-hero">
        <PosK m={m} />
        <Todo m={m} />
      </TbPanel>
      <Stores m={m} />
      <TbPanel title="최근 2주 기록" note={`${md(m.span[0])} ~ ${md(m.yday)} · 칸 하나 = 하루 · 칸에 올리면 메모`}>
        <Strip m={m} />
      </TbPanel>
      <Vendors m={m} />
      <ApiForm stores={data.stores} conns={conns} setConns={(f) => setConns((l) => f(l ?? []))} />
    </div>
  );
}
