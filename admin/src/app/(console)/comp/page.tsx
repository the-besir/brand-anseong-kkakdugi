'use client';

import { useEffect, useState } from 'react';
import { Kpi, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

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
const ready = () => toast('준비 중이에요');

/** 경쟁 · 배달: 기존 본사앱 viewComp (경쟁 브랜드 · 우리 매장 주변 경쟁점 · 배달) */
export default function CompPage() {
  const [tab, setTab] = useState<Tab>('brand');
  const [stores, setStores] = useState<Store[]>([]);

  useEffect(() => {
    api<Store[]>('stores')
      .then(setStores)
      .catch((e: Error) => toast(e.message));
  }, []);

  // 운영 매장 (폐업 · 거래처 제외)
  const op = stores.filter((s) => s.status !== 'CLOSED' && s.type !== 'PARTNER');

  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <div className="seg">
          {TABS.map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      {tab === 'brand' ? <CompBrand /> : tab === 'near' ? <CompNear op={op} /> : <CompDlv op={op} />}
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

/** 매장 반경 800m 경쟁점 (오픈업 조회는 서버 중계가 생기면 연결) */
function CompNear({ op }: { op: Store[] }) {
  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <span className="sm mut grow">매장 반경 800m 안의 쭈꾸미 · 낙지 · 오징어 전문점을 오픈업 공개 정보로 찾아요 (매장당 10~20초)</span>
        <button className="btn pri" onClick={ready}>
          전체 매장 찾기
        </button>
      </div>
      {op.map((s) => (
        <div key={s.id} className="card" style={{ marginBottom: 10 }}>
          <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
            <b style={{ fontSize: 16 }}>{s.name}</b>
            <span className="grow" />
            <span className="xs mut" />
            <button className="btn sm" onClick={ready}>
              찾기
            </button>
          </div>
          <div className="xs mut" style={{ marginTop: 6 }}>
            아직 찾지 않았어요
          </div>
        </div>
      ))}
      <div className="xs mut">
        출처: 오픈업(openub.com) 공개 정보 · 매장 한 곳의 매출은 로그인 정보라 건물 합계만 보여요. 직접 경쟁 = 이름에 쭈꾸미가 들어간 곳.
      </div>
    </>
  );
}

/** 매장별 배달 · 포장 (POS 일별 상세가 들어오면 채운다) + 배민 · 쿠팡이츠 평점 기록 */
function CompDlv({ op }: { op: Store[] }) {
  const inp = (ph: string) => (
    <input style={{ width: 60, padding: '4px 6px' }} inputMode="decimal" defaultValue="" placeholder={ph} onBlur={(e) => e.target.value && ready()} />
  );
  return (
    <div className="card">
      <h3>
        매장별 배달 · 포장 <span className="r xs mut">최근 30일 POS · 이전 30일과 비교</span>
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
            {op.map((s) => (
              <tr key={s.id}>
                <td>
                  <b>{s.name}</b>
                </td>
                <td className="n">
                  <span className="mut xs">POS 상세 없음</span>
                </td>
                <td className="n">—</td>
                <td className="n">
                  <b>—</b>
                </td>
                <td className="n">—</td>
                <td className="n">—</td>
                <td className="n">{inp('4.9')}</td>
                <td className="n">{inp('4.8')}</td>
              </tr>
            ))}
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
