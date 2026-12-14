'use client';

import { useState } from 'react';
import { Kpi, toast } from '@the-besir/ui';
import { AREA_ST } from './area-geo';

const SORTS: [string, string][] = [
  ['new', '최근 수정순'],
  ['name', '이름순'],
  ['size', '면적 큰 순'],
  ['near', '우리 매장과 가까운 순'],
];

/** 저장한 상권 관리 (기존 본사앱 viewAreaManage). 상권 API 가 생기기 전이라 목록은 비어 있다 */
export function AreaManage({ onDraw }: { onDraw: () => void }) {
  const [q, setQ] = useState('');
  const [fst, setFst] = useState('');
  const [sort, setSort] = useState('new');
  const all: never[] = [];
  const cnt = (_s: string) => 0;

  return (
    <>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi label="저장한 상권" value={`${all.length}개`} sub={AREA_ST.map((s) => `${s} ${cnt(s)}`).join(' · ')} />
        <Kpi label="전체 면적" value="—" sub="겹치는 부분 포함 합계" />
        <Kpi label="영업지역 지정" value="0개" sub="매장과 연결된 상권" />
        <Kpi label="겹침 경고" value="0개" sub="겹치는 상권 없음" />
      </div>
      <div className="card" style={{ padding: '12px 14px', marginBottom: 12 }}>
        <div className="row wrap" style={{ gap: 8 }}>
          <input id="amq" style={{ maxWidth: 240 }} placeholder="이름 · 태그 · 메모 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="seg">
            {[['', '전체'] as const, ...AREA_ST.map((s) => [s, s] as const)].map(([v, n]) => (
              <button key={v} className={fst === v ? 'on' : ''} onClick={() => setFst(v)}>
                {n}
                {v ? ` ${cnt(v)}` : ''}
              </button>
            ))}
          </div>
          <select style={{ width: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
          <span className="grow" />
          <button className="btn sm" onClick={onDraw}>
            + 새 상권 그리기
          </button>
          <button className="btn sm ghost" onClick={() => toast('내보낼 상권이 없어요')}>
            엑셀(CSV)
          </button>
          <button className="btn sm ghost" onClick={() => toast('내보낼 상권이 없어요')}>
            GeoJSON
          </button>
          <label className="btn sm ghost" style={{ cursor: 'pointer' }}>
            가져오기
            <input
              type="file"
              accept=".geojson,.json,application/geo+json,application/json"
              hidden
              onChange={(e) => {
                e.target.value = '';
                toast('준비 중이에요');
              }}
            />
          </label>
        </div>
      </div>
      <div className="card" style={{ padding: '6px 14px' }}>
        <div className="empty">
          아직 저장한 상권이 없어요. 지도에서 상권을 그려 저장해 보세요.
          <br />
          <button className="btn sm pri" style={{ marginTop: 10 }} onClick={onDraw}>
            + 첫 상권 그리기
          </button>
        </div>
      </div>
    </>
  );
}
