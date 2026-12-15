'use client';

import { useMemo, useState } from 'react';
import { Kpi, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { downloadCsv, downloadText } from '@/lib/download';
import { AreaEdit } from './area-edit';
import {
  AREA_ST,
  ST_KEY,
  ST_KO,
  areaColor,
  areaFmt,
  centroid,
  dist,
  fmt,
  polyArea,
  polysOverlap,
  type Area,
  type AreaStKo,
  type AreaStore,
  type LL,
} from './area-geo';

const SORTS: [string, string][] = [
  ['new', '최근 수정순'],
  ['name', '이름순'],
  ['size', '면적 큰 순'],
  ['near', '우리 매장과 가까운 순'],
];

/** 저장한 상권 관리 (기존 본사앱 viewAreaManage) */
export function AreaManage({
  areas,
  stores,
  onDraw,
  onShow,
  onUpsert,
  onDrop,
  onReload,
}: {
  areas: Area[];
  stores: AreaStore[];
  onDraw: () => void;
  onShow: (id: string) => void;
  onUpsert: (a: Area) => void;
  onDrop: (id: string) => void;
  onReload: () => void;
}) {
  const [q, setQ] = useState('');
  const [fst, setFst] = useState<'' | AreaStKo>('');
  const [sort, setSort] = useState('new');
  const [editing, setEditing] = useState<Area | null>(null);

  const cnt = (s: AreaStKo) => areas.filter((a) => a.status === ST_KEY[s]).length;
  const size = useMemo(() => new Map(areas.map((a) => [a.id, polyArea(a.shape.pts)])), [areas]);
  const open = stores.filter((s) => s.status !== 'CLOSED' && s.lat != null && s.lng != null);
  const nearest = (a: Area) => {
    const c = a.center ?? centroid(a.shape.pts);
    let best: { name: string; d: number } | null = null;
    for (const s of open) {
      const d = dist(c, [s.lat!, s.lng!]);
      if (!best || d < best.d) best = { name: s.name, d };
    }
    return best;
  };
  // 겹치는 상권 쌍
  const overlaps = useMemo(() => {
    const out = new Map<string, string[]>();
    for (let i = 0; i < areas.length; i++)
      for (let j = i + 1; j < areas.length; j++)
        if (polysOverlap(areas[i].shape.pts, areas[j].shape.pts)) {
          out.set(areas[i].id, [...(out.get(areas[i].id) ?? []), areas[j].name]);
          out.set(areas[j].id, [...(out.get(areas[j].id) ?? []), areas[i].name]);
        }
    return out;
  }, [areas]);
  const pairCount = [...overlaps.values()].reduce((s, v) => s + v.length, 0) / 2;
  const storeName = (id: string | null) => stores.find((s) => s.id === id)?.name;

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    const L = areas.filter(
      (a) =>
        (!fst || a.status === ST_KEY[fst]) &&
        (!k || [a.name, a.memo ?? '', ...a.tags, storeName(a.storeId) ?? ''].join(' ').toLowerCase().includes(k)),
    );
    if (sort === 'name') L.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    else if (sort === 'size') L.sort((a, b) => (size.get(b.id) ?? 0) - (size.get(a.id) ?? 0));
    else if (sort === 'near') L.sort((a, b) => (nearest(a)?.d ?? Infinity) - (nearest(b)?.d ?? Infinity));
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areas, q, fst, sort, size, stores]);

  const patch = async (a: Area, body: Partial<Area>, msg: string) => {
    try {
      onUpsert(await api<Area>(`areas/${a.id}`, { method: 'PATCH', body }));
      toast(msg);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const copy = async (a: Area) => {
    try {
      onUpsert(
        await api<Area>('areas', {
          body: { name: `${a.name} 복사`, status: a.status === 'TERRITORY' ? 'CANDIDATE' : a.status, shape: a.shape, color: a.color, tags: a.tags, memo: a.memo ?? '' },
        }),
      );
      toast('상권을 복사했어요');
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const del = async (a: Area) => {
    if (!confirm(`'${a.name}' 상권을 지울까요?`)) return;
    try {
      await api(`areas/${a.id}`, { method: 'DELETE' });
      onDrop(a.id);
      toast('지웠어요');
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const csv = () => {
    if (!list.length) return toast('내보낼 상권이 없어요');
    downloadCsv(
      `상권_${new Date().toISOString().slice(0, 10)}`,
      ['이름', '상태', '영업지역 매장', '면적(㎡)', '면적(평)', '중심 위도', '중심 경도', '가까운 매장', '거리(m)', '태그', '메모', '겹치는 상권'],
      list.map((a) => {
        const m2 = size.get(a.id) ?? 0;
        const c = a.center ?? centroid(a.shape.pts);
        const n = nearest(a);
        return [a.name, ST_KO[a.status], storeName(a.storeId) ?? '', Math.round(m2), Math.round(m2 / 3.3058), c[0], c[1], n?.name ?? '', n ? Math.round(n.d) : '', a.tags.join(' '), a.memo ?? '', (overlaps.get(a.id) ?? []).join(' ')];
      }),
    );
  };
  const geojson = () => {
    if (!list.length) return toast('내보낼 상권이 없어요');
    const fc = {
      type: 'FeatureCollection',
      features: list.map((a) => ({
        type: 'Feature',
        properties: { name: a.name, status: ST_KO[a.status], color: areaColor(a), tags: a.tags, memo: a.memo ?? '', store: storeName(a.storeId) ?? '' },
        // GeoJSON 은 [경도, 위도] 순서이고 고리를 닫는다
        geometry: { type: 'Polygon', coordinates: [[...a.shape.pts, a.shape.pts[0]].map(([la, ln]) => [ln, la])] },
      })),
    };
    downloadText(`상권_${new Date().toISOString().slice(0, 10)}.geojson`, JSON.stringify(fc), 'application/geo+json');
  };
  const importFile = async (f: File) => {
    try {
      const j = JSON.parse(await f.text()) as { type?: string; features?: unknown[] } & Record<string, unknown>;
      const feats = (j.type === 'FeatureCollection' ? j.features : [j]) as {
        properties?: Record<string, unknown>;
        geometry?: { type: string; coordinates: number[][][] | number[][][][] };
      }[];
      const rings: { name: string; status: AreaStKo; memo: string; pts: LL[] }[] = [];
      for (const ft of feats ?? []) {
        const g = ft.geometry;
        if (!g) continue;
        const polys = g.type === 'Polygon' ? [g.coordinates as number[][][]] : g.type === 'MultiPolygon' ? (g.coordinates as number[][][][]) : [];
        polys.forEach((poly, i) => {
          const ring = poly[0]?.map(([ln, la]) => [la, ln] as LL) ?? [];
          if (ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
          if (ring.length < 3) return;
          const p = ft.properties ?? {};
          const st = AREA_ST.includes(p.status as AreaStKo) ? (p.status as AreaStKo) : '후보';
          rings.push({ name: `${String(p.name ?? p.NAME ?? '가져온 상권')}${polys.length > 1 ? ` ${i + 1}` : ''}`.slice(0, 60), status: st, memo: String(p.memo ?? ''), pts: ring });
        });
      }
      if (!rings.length) return toast('가져올 다각형이 없어요');
      if (!confirm(`상권 ${rings.length}개를 가져올까요?`)) return;
      let ok = 0;
      for (const r of rings) {
        await api('areas', { body: { name: r.name, status: ST_KEY[r.status], memo: r.memo, shape: { type: 'poly', pts: r.pts } } })
          .then(() => ok++)
          .catch(() => {});
      }
      toast(`${ok}개를 가져왔어요${ok < rings.length ? ` · ${rings.length - ok}개 실패` : ''}`);
      onReload();
    } catch {
      toast('GeoJSON 파일을 읽지 못했어요');
    }
  };

  const total = areas.reduce((s, a) => s + (size.get(a.id) ?? 0), 0);
  const territory = areas.filter((a) => a.storeId).length;

  return (
    <>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi label="저장한 상권" value={`${areas.length}개`} sub={AREA_ST.map((s) => `${s} ${cnt(s)}`).join(' · ')} />
        <Kpi label="전체 면적" value={areas.length ? areaFmt(total).split(' · ')[0] : '—'} sub="겹치는 부분 포함 합계" />
        <Kpi label="영업지역 지정" value={`${territory}개`} sub="매장과 연결된 상권" />
        <Kpi label="겹침 경고" value={`${pairCount}개`} sub={pairCount ? '겹치는 상권 쌍' : '겹치는 상권 없음'} />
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
          <button className="btn sm ghost" onClick={csv}>
            엑셀(CSV)
          </button>
          <button className="btn sm ghost" onClick={geojson}>
            GeoJSON
          </button>
          <label className="btn sm ghost" style={{ cursor: 'pointer' }}>
            가져오기
            <input
              type="file"
              accept=".geojson,.json,application/geo+json,application/json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void importFile(f);
              }}
            />
          </label>
        </div>
      </div>
      <div className="card" style={{ padding: '6px 14px' }}>
        {!areas.length ? (
          <div className="empty">
            아직 저장한 상권이 없어요. 지도에서 상권을 그려 저장해 보세요.
            <br />
            <button className="btn sm pri" style={{ marginTop: 10 }} onClick={onDraw}>
              + 첫 상권 그리기
            </button>
          </div>
        ) : !list.length ? (
          <div className="empty">조건에 맞는 상권이 없어요</div>
        ) : (
          list.map((a) => {
            const n = nearest(a);
            const ov = overlaps.get(a.id);
            return (
              <div key={a.id} className="row wrap" style={{ gap: 10, padding: '10px 0', borderBottom: '1px solid var(--line)', opacity: a.hidden ? 0.55 : 1 }}>
                <i style={{ width: 14, height: 14, borderRadius: 4, background: areaColor(a), flex: 'none' }} />
                <div className="grow" style={{ minWidth: 200 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <b>{a.name}</b>
                    <span className="tag">{ST_KO[a.status]}</span>
                    {a.storeId && <span className="tag acc">{storeName(a.storeId)} 영업지역</span>}
                    {a.hidden && <span className="tag">숨김</span>}
                    {ov && <span className="tag r">겹침: {ov.join(', ')}</span>}
                  </div>
                  <div className="xs mut" style={{ marginTop: 2 }}>
                    {areaFmt(size.get(a.id) ?? 0)}
                    {n ? ` · ${n.name}에서 ${n.d >= 1000 ? `${(n.d / 1000).toFixed(1)}km` : `${fmt(Math.round(n.d))}m`}` : ''}
                    {a.tags.length ? ` · ${a.tags.map((t) => `#${t}`).join(' ')}` : ''}
                  </div>
                  {a.memo && (
                    <div className="xs" style={{ marginTop: 2, whiteSpace: 'pre-wrap' }}>
                      {a.memo}
                    </div>
                  )}
                </div>
                <div className="row" style={{ gap: 4 }}>
                  <button className="btn sm" onClick={() => onShow(a.id)}>
                    지도
                  </button>
                  <button className="btn sm ghost" onClick={() => setEditing(a)}>
                    고치기
                  </button>
                  <button className="btn sm ghost" onClick={() => patch(a, { hidden: !a.hidden }, a.hidden ? '지도에 다시 보여요' : '지도에서 숨겼어요')}>
                    {a.hidden ? '보이기' : '숨기기'}
                  </button>
                  <button className="btn sm ghost" onClick={() => copy(a)}>
                    복사
                  </button>
                  <button className="btn sm dan" onClick={() => del(a)}>
                    삭제
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      {editing && (
        <AreaEdit
          shape={editing.shape}
          area={editing}
          stores={stores}
          onClose={() => setEditing(null)}
          onSaved={(a) => {
            onUpsert(a);
            setEditing(null);
          }}
        />
      )}
    </>
  );
}
