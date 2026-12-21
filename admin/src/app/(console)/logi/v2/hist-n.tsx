'use client';

import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Icon, SkKpis, SkTable, SkWrap, TbPanel, TbSelect, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { OrderN } from './order-n';
import { ST_GROUP, addDays, dayL, dow, fmt, hhmm, inGroup, isDead, isIn, kstToday, manW, sum, type Cutoff, type Order, type StGroup, type Store } from './data';
import { DateField } from '@/components/date-field';

/* =====================================================================
 * 발주 내역 2차
 *   조절 줄: 매장 · 기간(최근 7 · 14 · 30일 또는 시작 날짜). 기간이 첫 화면에 불러온 60일보다 길면 그 기간을 따로 불러온다
 *   ① 윗부분: 왼쪽 그 기간 발주 건수(큰 숫자) · 들어온 금액 · 확정 기다림 · 반려 · 취소(누르면 그 상태만)
 *             오른쪽 날짜별 발주 막대 (들어온 · 저장만 · 반려/취소 세 겹). 막대를 누르면 그날만 본다
 *   ② 목록: 상태 칩(개수)으로 거르고, 날짜별(A) 또는 매장별(B)로 묶는다 (선택지 logi_hist). 묶음 머리 = 건수 · 금액
 *   한 번에 200건까지 (옛 화면과 같다). 묶음은 눌러서 접고 편다
 * ===================================================================== */

const RANGES: [number, string][] = [
  [7, '7일'],
  [14, '14일'],
  [30, '30일'],
];
const MAX = 200;
/** 묶음 하나. strip: 매장별 묶음 머리의 날짜 칸 (기간이 31일 이하일 때만), dead: 반려 · 취소 건수 (빨간 글자) */
type Grp = { key: string; title: string; sub: string; os: Order[]; n: number; dead: number; strip?: ('in' | 'draft' | 'dead' | 'no')[] };

/* ---------- 윗부분: 기간 요약 + 날짜별 막대 ---------- */
function HistHero({
  base,
  from,
  today,
  sel,
  onPick,
  onGroup,
  at,
  onRefresh,
}: {
  base: Order[];
  from: string;
  today: string;
  sel: string | null;
  onPick: (d: string | null) => void;
  onGroup: (g: StGroup) => void;
  at: number | null;
  onRefresh: () => void;
}) {
  const days: string[] = [];
  for (let d = from; d <= today && days.length < 400; d = addDays(d, 1)) days.push(d);
  const daily = days.map((day) => {
    const os = base.filter((o) => o.orderDate === day);
    const inn = os.filter(isIn);
    return { day, n: os.length, inn: inn.length, amt: sum(inn.map((o) => o.total)), draft: os.filter((o) => o.status === 'DRAFT').length, dead: os.filter(isDead).length };
  });
  const max = Math.max(1, ...daily.map((d) => d.n));
  const live = base.filter(isIn);
  const wait = base.filter((o) => o.status === 'SUBMITTED').length;
  const dead = base.filter(isDead).length;
  const top = daily.reduce<(typeof daily)[number] | null>((a, d) => (!a || d.n > a.n ? d : a), null);
  const few = days.length <= 16;
  const st = { '--n': days.length } as CSSProperties;
  return (
    <TbPanel className="tb-hero tb-logi-hero tb-logi-hhero">
      <div className="tb-hero-k">
        <p className="tb-hero-l">
          {dayL(from)}부터 {days.length}일 발주
        </p>
        <p className="tb-hero-v">
          {fmt(base.length)}
          <span className="tb-u">건</span>
        </p>
        <p className="tb-hero-d">
          <span>들어온 발주 {live.length ? `${fmt(live.length)}건 · ${manW(sum(live.map((o) => o.total)))}` : '없어요'}</span>
        </p>
        <dl className="tb-kv">
          <div>
            <dt>하루 평균</dt>
            <dd>{days.length ? `${fmt(Math.round(base.length / days.length))}건` : '–'}</dd>
          </div>
          <div>
            <dt>확정 기다림</dt>
            <dd>
              {wait ? (
                <button type="button" className="tb-link" onClick={() => onGroup('wait')}>
                  {wait}건 보기
                </button>
              ) : (
                '없어요'
              )}
            </dd>
          </div>
          <div>
            <dt>반려 · 취소</dt>
            <dd>
              {dead ? (
                <button type="button" className="tb-link" onClick={() => onGroup('dead')}>
                  {dead}건 보기
                </button>
              ) : (
                '없어요'
              )}
            </dd>
          </div>
          <div>
            <dt>가장 많은 날</dt>
            <dd>{top?.n ? `${dayL(top.day)} · ${top.n}건` : '–'}</dd>
          </div>
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>날짜별 발주</h2>
          <p>{sel ? `${dayL(sel)}만 보는 중 · 한 번 더 누르면 모두` : '막대를 누르면 그날만 봐요'}</p>
          <div className="tb-sec-a">
            {at ? <span className="tb-logi-at">{hhmm(new Date(at).toISOString())} 기준</span> : null}
            <button type="button" className="tb-btn tb-btn-text" onClick={onRefresh}>
              <Icon name="refresh" size={16} />
              새로고침
            </button>
          </div>
        </header>
        <div className={`tb-logi-hbar ${sel ? 'has-sel' : ''}`} style={st}>
          <div className="p">
            {daily.map((d) => {
              const label = `${dayL(d.day)} · ${d.n ? `${d.n}건${d.inn ? ` · 들어온 발주 ${manW(d.amt)}` : ''}${d.dead ? ` · 반려 · 취소 ${d.dead}건` : ''}` : '발주 없음'}`;
              return (
                <button
                  key={d.day}
                  type="button"
                  className={`c ${d.day === sel ? 'on' : ''} ${d.day === today ? 'now' : ''}`}
                  aria-pressed={d.day === sel}
                  aria-label={label}
                  title={label}
                  disabled={!d.n}
                  onClick={() => onPick(d.day === sel ? null : d.day)}
                >
                  {d.n ? (
                    <span className="st" style={{ height: `${(d.n / max) * 100}%` }}>
                      {few ? <em>{d.n}</em> : null}
                      {d.dead ? <i className="dead" style={{ flexGrow: d.dead }} /> : null}
                      {d.draft ? <i className="draft" style={{ flexGrow: d.draft }} /> : null}
                      {d.inn ? <i className="in" style={{ flexGrow: d.inn }} /> : null}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="x" aria-hidden="true">
            {days.map((d, i) => {
              const n = Number(d.slice(8));
              const show = few || d === today || i === 0 || (n % 5 === 0 && Math.abs(days.length - 1 - i) > 1 && i > 1);
              return (
                <span key={d} className={`${d === today ? 'now' : ''} ${dow(d) === 0 || dow(d) === 6 ? 'we' : ''}`}>
                  {show ? (d === today ? '오늘' : n === 1 || i === 0 ? `${Number(d.slice(5, 7))}/${n}` : n) : ''}
                </span>
              );
            })}
          </div>
        </div>
        <p className="tb-legend tb-logi-hbar-k">
          <span>
            <i className="tb-sw tb-logi-k-bar" />
            들어온 발주
          </span>
          <span>
            <i className="tb-sw tb-logi-k-draft" />
            저장만
          </span>
          <span>
            <i className="tb-sw tb-logi-k-dead" />
            반려 · 취소
          </span>
        </p>
      </div>
    </TbPanel>
  );
}

export function HistN({
  orders,
  cutoff,
  stores,
  canWrite,
  at,
  onChanged,
  onRefresh,
}: {
  orders: Order[] | null;
  cutoff: Cutoff | null;
  stores: Store[] | null;
  canWrite: boolean;
  at: number | null;
  onChanged: () => void;
  onRefresh: () => void;
}) {
  const v = useOption('logi_hist');
  const today = cutoff?.today ?? kstToday();
  const [store, setStore] = useState('');
  const [from, setFrom] = useState(() => addDays(kstToday(), -14));
  const [g, setG] = useState<StGroup>('all');
  const [day, setDay] = useState<string | null>(null);
  const [far, setFar] = useState<{ from: string; orders: Order[] } | null>(null);
  const [farErr, setFarErr] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const loadedFrom = addDays(today, -60);
  const needFar = from < loadedFrom;

  useEffect(() => {
    if (!needFar) return;
    let live = true;
    setFarErr(null);
    api<{ orders: Order[] }>(`orders?from=${from}&to=${today}`)
      .then((r) => live && setFar({ from, orders: r.orders }))
      .catch((e: Error) => live && setFarErr(e.message));
    return () => {
      live = false;
    };
  }, [needFar, from, today, orders]);

  const src = needFar ? (far?.from === from ? far.orders : null) : orders;
  /** 기간 · 매장으로 거른 것 (윗부분 요약 · 막대는 이것으로) */
  const ranged = useMemo(() => (src ?? []).filter((o) => o.orderDate >= from && (!store || o.storeId === store)), [src, from, store]);
  // 고른 날이 기간 밖으로 나가면 풀린 것으로 본다
  const sel = day && day >= from && day <= today ? day : null;
  const base = sel ? ranged.filter((o) => o.orderDate === sel) : ranged;
  const L = base.filter((o) => inGroup(o, g));
  const shown = L.slice(0, MAX);
  const live = base.filter(isIn);

  const span: string[] = [];
  for (let d = from; d <= today && span.length < 32; d = addDays(d, 1)) span.push(d);
  const groups: Grp[] = (() => {
    const map = new Map<string, Order[]>();
    for (const o of shown) {
      const k = v === 'b' ? o.storeId : o.orderDate;
      map.set(k, [...(map.get(k) ?? []), o]);
    }
    // 줄은 최근 200건(shown)까지만 그리지만, 묶음 머리의 건수 · 금액 · 날짜 칸은 거른 전체(L)로 센다
    const keyOf = (o: Order) => (v === 'b' ? o.storeId : o.orderDate);
    const out = [...map.entries()].map(([k, os]) => {
      const all = L.filter((o) => keyOf(o) === k);
      const inn = all.filter(isIn);
      const amt = manW(sum(inn.map((o) => o.total)));
      const dead = all.filter(isDead).length;
      if (v === 'b') {
        const last = all.reduce((a, o) => (o.orderDate > a ? o.orderDate : a), '');
        // 기간이 31일 이하면 머리 줄 오른쪽에 날짜 칸: 그 매장이 어느 날 발주했는지 한눈에
        const strip =
          span.length <= 31 && !sel
            ? span.map((d) => {
                const x = all.filter((o) => o.orderDate === d);
                return x.some(isIn) ? 'in' : x.some((o) => o.status === 'DRAFT') ? 'draft' : x.length ? 'dead' : 'no';
              })
            : undefined;
        // 날짜 칸이 있으면 '마지막 발주'는 칸이 보여 주니 글에서 뺀다 (좁은 화면에서 글이 잘리지 않게)
        return {
          key: k,
          title: storeShort(os[0].storeName ?? stores?.find((x) => x.id === k)?.name ?? ''),
          sub: `${all.length}건 · ${inn.length ? amt : '들어온 발주 없음'}${strip ? '' : ` · 마지막 ${dayL(last)}`}`,
          os,
          n: all.length,
          dead,
          strip,
        };
      }
      return { key: k, title: k === today ? `오늘 ${dayL(k)}` : dayL(k), sub: `${all.length}건 · ${inn.length ? amt : '들어온 발주 없음'}`, os, n: all.length, dead };
    });
    return v === 'b' ? out.sort((a, b) => b.n - a.n) : out;
  })();

  // 날짜별은 앞의 세 날을 펴 두고, 매장별은 모두 접어 둔다 (매장 하나만 고르거나 날을 고르면 편다)
  const isOpen = (k: string, i: number) => open[`${v}|${k}`] ?? (v === 'b' ? !!store || !!sel : i < 3);
  const allOpen = groups.length > 0 && groups.every((x, i) => isOpen(x.key, i));
  const toggleAll = () => setOpen(Object.fromEntries(groups.map((x) => [`${v}|${x.key}`, !allOpen])));

  const opts: TbOption[] = [
    { value: '', label: '전체 매장' },
    ...(stores ?? [])
      .filter((s) => s.status !== 'CLOSED')
      .map((s) => ({ value: s.id, label: storeShort(s.name), hint: s.type === 'PARTNER' ? '취급점' : s.status === 'PREPARING' ? '오픈 준비' : undefined })),
  ];
  const days = Math.round((Date.parse(today) - Date.parse(from)) / 86_400_000);
  const chips = ST_GROUP.map(([k, l]) => [k, l, base.filter((o) => inGroup(o, k)).length] as const).filter(([k, , n]) => k === 'all' || n || k === g);
  const toList = (k: StGroup) => {
    setG(k);
    document.querySelector('.tb-logi-histp')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="tb-stack tb-logi-hist">
      <div className="tb-ctl">
        <TbSelect label="매장" value={store} options={opts} onChange={setStore} searchable />
        <div className="tb-chips" role="group" aria-label="기간">
          {RANGES.map(([n, l]) => (
            <button key={n} type="button" className="tb-chip" aria-pressed={days === n} onClick={() => setFrom(addDays(today, -n))}>
              최근 {l}
            </button>
          ))}
        </div>
        <label className="tb-logi-from">
          <DateField value={from} max={today} ariaLabel="시작 날짜" onChange={(v) => v && setFrom(v)} />
          <span>부터</span>
        </label>
        {sel ? (
          <button type="button" className="tb-btn tb-logi-daysel" onClick={() => setDay(null)} aria-label={`${dayL(sel)}만 보기 풀기`}>
            {dayL(sel)}만
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
      </div>

      {!src || !stores ? (
        farErr ? (
          <TbPanel title="발주 내역">
            <p className="tb-empty">발주를 불러오지 못했어요 ({farErr})</p>
          </TbPanel>
        ) : (
          <SkWrap label="발주 내역을 불러오는 중" className="sk-page">
            <SkKpis n={3} />
            <SkTable rows={8} cols={5} />
          </SkWrap>
        )
      ) : (
        <>
          <HistHero base={ranged} from={from} today={today} sel={sel} onPick={setDay} onGroup={toList} at={at} onRefresh={onRefresh} />
          <TbPanel
            className="tb-logi-histp"
            title="발주 내역"
            note={`${sel ? dayL(sel) : `${dayL(from)}부터`} · ${fmt(base.length)}건 · 들어온 발주 ${live.length ? manW(sum(live.map((o) => o.total))) : '없어요'}`}
            actions={
              groups.length > 1 ? (
                <button type="button" className="tb-btn tb-btn-text" onClick={toggleAll}>
                  {allOpen ? '모두 접기' : '모두 펴기'}
                </button>
              ) : null
            }
          >
            <div className="tb-rk-ctl">
              <div className="tb-chips" role="group" aria-label="상태로 거르기">
                {chips.map(([k, l, n]) => (
                  <button key={k} type="button" className="tb-chip" aria-pressed={g === k} onClick={() => setG(k)}>
                    {l} {fmt(n)}
                  </button>
                ))}
              </div>
            </div>
            {groups.length ? (
              <div className="tb-logi-grp">
                {groups.map((x, i) => {
                  const op = isOpen(x.key, i);
                  return (
                    <section key={x.key} className={`tb-logi-grp-s ${op ? 'is-open' : ''}`}>
                      <button type="button" className="tb-logi-grp-h" aria-expanded={op} onClick={() => setOpen((s) => ({ ...s, [`${v}|${x.key}`]: !op }))}>
                        <b>{x.title}</b>
                        <span>{x.sub}</span>
                        {x.dead && g !== 'dead' ? <em className="tb-logi-grp-w">반려 · 취소 {x.dead}</em> : null}
                        {x.strip ? (
                          <span className="tb-logi-strip" aria-label={`${x.title} 날짜별 발주`} role="img">
                            {x.strip.map((t, j) => (
                              <i key={span[j]} className={`is-${t} ${span[j] === today ? 'now' : ''}`} title={`${dayL(span[j])} ${t === 'in' ? '발주' : t === 'draft' ? '저장만' : t === 'dead' ? '반려 · 취소' : '없음'}`} />
                            ))}
                          </span>
                        ) : null}
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                          <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>
                      {op ? (
                        <ul className="tb-logi-ol">
                          {x.os.map((o) => (
                            <OrderN key={o.id} o={o} canWrite={canWrite} cutoff={cutoff} onChanged={onChanged} showDate={v === 'b'} />
                          ))}
                        </ul>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            ) : (
              <p className="tb-empty">{base.length ? '이 상태의 발주가 없어요' : sel ? '이날 발주가 없어요' : '이 기간에 발주가 없어요'}</p>
            )}
            {L.length > MAX ? <p className="tb-foot">{fmt(L.length)}건 중 최근 {MAX}건만 보여요. 매장이나 기간을 좁혀 보세요.</p> : null}
          </TbPanel>
        </>
      )}
    </div>
  );
}
