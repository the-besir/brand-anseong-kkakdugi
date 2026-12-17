'use client';

import { useEffect, useState } from 'react';
import { Kpi, SkList, SkTable, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';

interface Store {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
}

type Tab = 'brand' | 'near' | 'dlv';
const TABS: [Tab, string][] = [
  ['brand', '경쟁 브랜드'],
  ['near', '우리 매장 주변 경쟁점'],
  ['dlv', '배달'],
];

/* 쭈꾸미 프랜차이즈 정보공개서 값 (기존 본사앱 COMP_BR 그대로)
   [브랜드, 가맹점, 직영, 2025 신규, 종료·해지, 가맹점 평균 연매출(만원), 창업 비용(만원), 가맹 시작, 메모] */
const COMP_AT = '2026-11-26';
type Br = [string, number, number, number, number, number | null, number, string, string];
const COMP_BR: Br[] = [
  ['안성깍뚜기', 11, 0, 3, 4, 26670, 8160, '2018.01', '우리 브랜드'],
  ['진돗가비불쭈꾸미', 38, 0, 18, 1, 111564, 16400, '2020.01', ''],
  ['만복한쭈꾸미낙지볶음', 22, 0, 3, 0, 117195, 18210, '2014.06', ''],
  ['사월에보리밥과쭈꾸미', 13, 6, 4, 1, 68659, 16680, '2017.04', ''],
  ['쭈꾸미도사', 32, 0, 2, 5, 37451, 6550, '2019.04', ''],
  ['황금쭈꾸미집', 5, 0, 1, 1, 38177, 5830, '2021.05', '대구'],
  ['홍스쭈꾸미', 6, 0, 0, 0, 35405, 5665, '2009.07', ''],
  ['형제쭈꾸미', 3, 1, 3, 0, 33333, 8340, '2025.04', ''],
  ['강금옥쭈꾸미', 9, 0, 1, 0, 27605, 6789, '2021.12', ''],
  ['신화쭈꾸미', 3, 1, 1, 0, 27037, 9630, '2023.08', ''],
  ['火남촌쭈꾸미', 3, 0, 0, 1, 23971, 7680, '2024.09', ''],
  ['뚜선장 쭈꾸미호', 121, 0, 40, 33, 1641, 5205, '2023.10', '소형 · 배달형'],
  ['쭈꾸미협동조합', 91, 0, 42, 0, null, 1320, '2024.08', '소자본 · 매출 미공시'],
  ['쭈꾸미한판', 8, 0, 0, 3, null, 13820, '2022.01', ''],
  ['이수쭈꾸미', 2, 0, 0, 3, 13300, 12695, '2023.08', '철판 쭈꾸미'],
];

const fmt = (n: number) => n.toLocaleString('ko-KR');

/** 경쟁 · 배달: 기존 본사앱 viewComp (경쟁 브랜드 · 우리 매장 주변 경쟁점 · 배달) */
export default function CompPage() {
  const { me } = useMe();
  const [tab, setTab] = useState<Tab>('brand');
  const [stores, setStores] = useState<Store[]>([]);
  const [ready, setReady] = useState(false); // 매장 목록 첫 불러오기가 끝났는지 (실패해도 끝)
  // 배달 탭에는 매장별 매출 금액이 나오므로 매출 메뉴 보기 권한이 있어야 본다 (서버도 같은 규칙)
  const tabs = TABS.filter(([k]) => k !== 'dlv' || (me?.access.sales ?? 'NONE') !== 'NONE');

  useEffect(() => {
    api<Store[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);

  // 운영 매장 (폐업 · 거래처 제외)
  const op = stores.filter((s) => s.status !== 'CLOSED' && s.type !== 'PARTNER');

  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <div className="seg">
          {tabs.map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {tab === 'brand' ? (
        <CompBrand />
      ) : !ready ? (
        // 매장 목록을 받기 전: 주변 경쟁점은 매장 카드 목록, 배달은 매장 표 모양
        tab === 'near' ? (
          <SkList rows={5} />
        ) : (
          <SkTable rows={8} cols={8} />
        )
      ) : tab === 'near' ? <CompNear op={op} /> : tabs.some(([k]) => k === 'dlv') ? <CompDlv op={op} /> : null}
    </>
  );
}

function CompBrand() {
  const R = COMP_BR.slice().sort((a, b) => (b[5] || 0) - (a[5] || 0));
  const me = COMP_BR[0];
  const w = R.filter((r) => r[5] && r[1] >= 5);
  const med = (() => {
    const v = w.map((r) => r[5]!).sort((a, b) => a - b);
    return v.length ? v[Math.floor(v.length / 2)] : null;
  })();
  const m = (v: number | null) => (v == null ? '—' : `${fmt(Math.round(v / 12))}만`);
  return (
    <>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi label="우리 가맹점 평균 월매출" value={m(me[5])} sub={`2025년 정보공개서 · ${me[1]}곳`} />
        <Kpi label="쭈꾸미 브랜드 중간값" value={m(med)} sub={`가맹점 5곳 이상 ${w.length}개 브랜드`} />
        <Kpi label="2025년 우리 증감" value={`+${me[3]} / −${me[4]}`} sub="신규 개점 / 종료 · 해지" />
        <Kpi label="빠르게 크는 곳" value="진돗가비불쭈꾸미" sub={`1년에 +18곳 · 월 ${m(111564)}`} />
      </div>
      <div className="card">
        <h3>
          쭈꾸미 프랜차이즈 비교 <span className="r xs mut">공정위 정보공개서(2025년 말 기준) · {COMP_AT} 수집</span>
        </h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>브랜드</th>
                <th className="n">가맹점</th>
                <th className="n">2025 신규</th>
                <th className="n">종료 · 해지</th>
                <th className="n">가맹점 평균 월매출</th>
                <th className="n">창업 비용</th>
                <th>가맹 시작</th>
              </tr>
              {R.map((r) => (
                <tr key={r[0]} style={r[0] === '안성깍뚜기' ? { background: 'rgba(229,67,47,.08)' } : undefined}>
                  <td>
                    <b>{r[0]}</b>
                    {r[8] && <div className="xs mut">{r[8]}</div>}
                  </td>
                  <td className="n">
                    {r[1]}
                    {r[2] ? <> <span className="xs mut">+직영 {r[2]}</span></> : null}
                  </td>
                  <td className={`n ${r[3] >= 10 ? 'grn' : ''}`}>{r[3]}</td>
                  <td className={`n ${r[4] >= 3 ? 'red' : ''}`}>{r[4]}</td>
                  <td className="n">{m(r[5])}</td>
                  <td className="n">{r[6] ? `${fmt(r[6])}만` : '—'}</td>
                  <td className="xs">{r[7]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="sm" style={{ marginTop: 10, lineHeight: 1.7 }}>
          <b>읽는 법</b>
          <br />· 우리 가맹점 평균 월매출(약 {m(me[5])})은 쭈꾸미 브랜드 중간값({m(med)})보다{' '}
          {med && me[5]! < med ? '낮아요. 상담 때 매출보다 창업 비용 대비 수익성(투자 회수)을 강조하는 게 유리해요' : '높아요'}.
          <br />· 진돗가비불쭈꾸미 · 만복한쭈꾸미낙지볶음은 대형 매장(창업 1.6~1.8억)으로 월 9천만 원대예요. 뚜선장 · 쭈꾸미협동조합은 소자본 · 배달형으로 숫자만 빠르게
          늘고 있어요.
          <br />· 2025년 우리는 신규 3 · 종료 · 해지 4로 순감이에요. 가맹 개설 관리와 매장 진단으로 이탈을 줄이는 게 먼저예요.
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          출처: 공정거래위원회 가맹사업거래 정보공개서 값을 정리한 프차몰(fchamall.com). 평균 매출은 가맹점주 신고 기준이라 입지 · 규모에 따라 차이가 커요.
          정보공개서는 1년에 한 번 바뀌어서 내년 4~5월에 다시 수집하면 돼요.
        </div>
      </div>
    </>
  );
}

interface NearPlace {
  id: string;
  name: string;
  category: string;
  distance: number;
  address: string;
  phone: string;
  url: string;
  direct: boolean;
  /** 오픈업 건물 이름 · 추정 월매출(만 원) · 매장 수 (2026-12-16 오픈업으로 바꾼 뒤부터) */
  building?: string;
  buildingSales?: number | null;
  buildingStores?: number;
}
interface Scan {
  storeId: string;
  radius: number;
  at: string;
  places: NearPlace[];
}

const squash = (s: string) => s.replace(/[\s火]/g, '');
/** 경쟁 브랜드 표의 브랜드 이름이 들어간 가게면 그 브랜드 */
const brandOf = (name: string) => COMP_BR.slice(1).find((b) => squash(name).includes(squash(b[0])))?.[0];
const dtShort = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 만 원 → '1.2억' / '3,400만' */
const won = (v: number) => (v >= 10000 ? `${Math.round(v / 1000) / 10}억` : `${Math.round(v).toLocaleString('ko-KR')}만`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 매장 반경 800m 쭈꾸미 · 낙지 · 오징어 가게 (맥미니가 오픈업에서 찾는다) */
function CompNear({ op }: { op: Store[] }) {
  const [scans, setScans] = useState<Record<string, Scan>>({});
  const [radius, setRadius] = useState(800);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [all, setAll] = useState<{ i: number; n: number } | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [ready, setReady] = useState(false); // 찾은 기록 첫 불러오기가 끝났는지 (실패해도 끝)

  useEffect(() => {
    api<{ radius: number; scans: Scan[] }>('comp/near')
      .then((r) => {
        setRadius(r.radius);
        setScans(Object.fromEntries(r.scans.map((x) => [x.storeId, x])));
      })
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);

  const scan = async (s: Store, quiet = false) => {
    setBusy((b) => ({ ...b, [s.id]: true }));
    try {
      // 맥미니에 맡기고 끝날 때까지 몇 초마다 묻는다 (건물 수에 따라 1~3분)
      const { jobId } = await api<{ jobId: string }>(`comp/near/${s.id}`, { method: 'POST' });
      const until = Date.now() + 8 * 60_000;
      for (;;) {
        await sleep(4000);
        const st = await api<{ status: string; error: string | null; result: Scan | null }>(`comp/near/jobs/${jobId}`);
        if (st.status === 'DONE' && st.result) {
          const r = st.result;
          setScans((x) => ({ ...x, [s.id]: r }));
          if (!quiet) toast(`${s.name} 주변 ${r.places.length}곳을 찾았어요`);
          return true;
        }
        if (st.status === 'FAILED' || st.status === 'CANCELED') throw new Error(`${s.name}: ${st.error || '맥미니가 찾지 못했어요'}`);
        if (Date.now() > until) throw new Error(`${s.name}: 8분 안에 끝나지 않았어요. 맥미니를 확인해 주세요`);
      }
    } catch (e) {
      toast((e as Error).message, 4000);
      return false;
    } finally {
      setBusy((b) => ({ ...b, [s.id]: false }));
    }
  };
  const scanAll = async () => {
    if (all) return;
    // 한꺼번에 맡기고(맥미니는 차례로 처리) 끝나는 대로 센다
    let ok = 0,
      done = 0;
    setAll({ i: 0, n: op.length });
    await Promise.all(
      op.map(async (s) => {
        if (await scan(s, true)) ok++;
        setAll({ i: ++done, n: op.length });
      }),
    );
    setAll(null);
    toast(`${ok} / ${op.length}개 매장을 찾았어요`);
  };

  if (!ready) return <SkList rows={5} />;
  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <span className="sm mut grow">
          매장 반경 {radius >= 1000 ? `${radius / 1000}km` : `${radius}m`} 안의 쭈꾸미 · 낙지 · 오징어 가게를 맥미니가 오픈업에서 찾아요 (매장당 1~3분)
        </span>
        <button className="btn pri" disabled={!!all || !op.length} onClick={scanAll}>
          {all ? `찾는 중 · ${all.i} / ${all.n} 끝남` : '전체 매장 찾기'}
        </button>
      </div>
      {op.map((s) => {
        const sc = scans[s.id];
        const P = sc?.places ?? [];
        const direct = P.filter((p) => p.direct);
        const shown = open[s.id] ? P : P.slice(0, 6);
        return (
          <div key={s.id} className="card" style={{ marginBottom: 10 }}>
            <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
              <b style={{ fontSize: 16 }}>{s.name}</b>
              {sc && (
                <>
                  <span className={`tag ${direct.length ? 'r' : ''}`}>직접 경쟁 {direct.length}</span>
                  <span className="tag">비슷한 메뉴 {P.length - direct.length}</span>
                </>
              )}
              <span className="grow" />
              <span className="xs mut">{sc ? `${dtShort(sc.at)} 기준` : ''}</span>
              <button className="btn sm" disabled={!!busy[s.id] || !!all} onClick={() => scan(s)}>
                {busy[s.id] ? '찾는 중…' : sc ? '다시 찾기' : '찾기'}
              </button>
            </div>
            {!sc ? (
              <div className="xs mut" style={{ marginTop: 6 }}>
                아직 찾지 않았어요
              </div>
            ) : !P.length ? (
              <div className="xs mut" style={{ marginTop: 6 }}>
                반경 안에 쭈꾸미 · 낙지 · 오징어 음식점이 없어요
              </div>
            ) : (
              <div className="tw" style={{ marginTop: 8 }}>
                <table>
                  <tbody>
                    {shown.map((p) => {
                      const br = brandOf(p.name);
                      return (
                        <tr key={p.id}>
                          <td>
                            <a href={p.url} target="_blank" rel="noreferrer">
                              <b>{p.name}</b>
                            </a>{' '}
                            {p.direct && <span className="tag r">직접</span>} {br && <span className="tag">{br}</span>}
                            <div className="xs mut">{p.category}</div>
                          </td>
                          <td className="xs mut">
                            {p.building || p.address}
                            {p.buildingStores != null && (
                              <div>
                                {p.buildingSales ? `건물 월 ${won(p.buildingSales)}` : '건물 매출 정보 없음'} · 매장 {p.buildingStores}개
                              </div>
                            )}
                          </td>
                          <td className="n">{p.distance >= 1000 ? `${(p.distance / 1000).toFixed(1)}km` : `${p.distance}m`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {P.length > 6 && (
                  <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))}>
                    {open[s.id] ? '접기' : `${P.length - 6}곳 더 보기`}
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
      <div className="xs mut">
        출처: 오픈업(openub.com) 건물별 매장 목록 · 추정 매출 (맥미니의 오픈업 계정으로 조회). 이름에 쭈꾸미 · 주꾸미 · 쭈삼 · 낙지 · 문어 · 오징어가 들어간
        가게만, 우리 매장은 빼요. 직접 경쟁 = 이름에 쭈꾸미 · 주꾸미 · 쭈삼이 들어간 곳. 매출은 가게 한 곳이 아니라 그 가게가 있는 건물 전체 추정치예요.
      </div>
    </>
  );
}

interface DlvRow {
  storeId: string;
  days: number;
  total: number;
  delivery: number;
  takeout: number;
  share: number | null;
  prevShare: number | null;
  rating: { baemin: number | null; coupang: number | null; at: string } | null;
}

const man = (v: number) => `${fmt(Math.round(v / 10000))}만`;

/** 매장별 최근 30일 배달 · 포장 (POS 일별 상세) + 배민 · 쿠팡이츠 평점 기록 */
function CompDlv({ op }: { op: Store[] }) {
  const [d, setD] = useState<{ from: string; to: string; rows: Record<string, DlvRow> } | null>(null);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패해도 끝)

  useEffect(() => {
    api<{ from: string; to: string; rows: DlvRow[] }>('comp/dlv')
      .then((r) => setD({ ...r, rows: Object.fromEntries(r.rows.map((x) => [x.storeId, x])) }))
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  }, []);

  const save = async (s: Store, key: 'baemin' | 'coupang', raw: string) => {
    const cur = d?.rows[s.id]?.rating?.[key] ?? null;
    const v = raw.trim() === '' ? null : Number(raw);
    if (v === cur) return;
    if (v != null && (!Number.isFinite(v) || v < 0 || v > 5)) return toast('평점은 0 ~ 5 사이로 적어 주세요');
    try {
      const rating = await api<DlvRow['rating']>(`comp/dlv/${s.id}`, { method: 'PUT', body: { [key]: v } });
      setD((x) => (x ? { ...x, rows: { ...x.rows, [s.id]: { ...(x.rows[s.id] as DlvRow), rating } } } : x));
      toast(`${s.name} ${key === 'baemin' ? '배민' : '쿠팡이츠'} 평점을 저장했어요`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const inp = (s: Store, key: 'baemin' | 'coupang', ph: string) => (
    <input
      key={`${s.id}-${key}-${d?.rows[s.id]?.rating?.[key] ?? ''}`}
      style={{ width: 60, padding: '4px 6px' }}
      inputMode="decimal"
      defaultValue={d?.rows[s.id]?.rating?.[key] ?? ''}
      placeholder={ph}
      onBlur={(e) => save(s, key, e.target.value)}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
  if (!ready) return <SkTable rows={8} cols={8} />;
  return (
    <div className="card">
      <h3>
        매장별 배달 · 포장{' '}
        <span className="r xs mut">{d ? `${d.from.slice(5).replace('-', '/')} ~ ${d.to.slice(5).replace('-', '/')} POS · 이전 30일과 비교` : '최근 30일 POS · 이전 30일과 비교'}</span>
      </h3>
      <div className="tw">
        <table>
          <tbody>
            <tr>
              <th>매장</th>
              <th className="n">매출</th>
              <th className="n">배달</th>
              <th className="n">배달 비중</th>
              <th className="n">이전 30일</th>
              <th className="n">포장</th>
              <th className="n">배민 평점</th>
              <th className="n">쿠팡이츠 평점</th>
            </tr>
            {op.map((s) => {
              const r = d?.rows[s.id];
              const has = !!r?.days;
              const diff = r?.share != null && r.prevShare != null ? Math.round((r.share - r.prevShare) * 10) / 10 : null;
              return (
                <tr key={s.id}>
                  <td>
                    <b>{s.name}</b>
                    {r?.rating?.at && <div className="xs mut">평점 {r.rating.at.slice(5).replace('-', '/')} 기록</div>}
                  </td>
                  <td className="n">{has ? man(r!.total) : <span className="mut xs">POS 상세 없음</span>}</td>
                  <td className="n">{has ? man(r!.delivery) : '—'}</td>
                  <td className="n">
                    <b>{r?.share != null ? `${r.share}%` : '—'}</b>
                  </td>
                  <td className="n">
                    {r?.prevShare != null ? `${r.prevShare}%` : '—'}
                    {diff ? <div className={`xs ${diff > 0 ? 'red' : 'grn'}`}>{diff > 0 ? `▲${diff}` : `▼${-diff}`}p</div> : null}
                  </td>
                  <td className="n">{has ? man(r!.takeout) : '—'}</td>
                  <td className="n">{inp(s, 'baemin', '4.9')}</td>
                  <td className="n">{inp(s, 'coupang', '4.8')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        배달 · 포장은 POS 일별 상세(키움 · 오케이포스)에서 나와요. 배민 · 쿠팡이츠 평점은 사장님 앱에서만 정확히 보여서 직접 적어 두는 칸이에요(적은 날짜가
        기록돼요). 배달 비중이 높은 매장은 배달앱 리뷰 · 광고비도 함께 챙겨 주세요.
      </div>
    </div>
  );
}
