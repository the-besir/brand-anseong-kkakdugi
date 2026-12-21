'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sk, SkWrap, TbPanel, TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOption } from '@/design/options';
import { downloadCsv, downloadText } from '@/lib/download';
import { AREA_ST, ST_KEY, ST_KO, areaColor, polyArea, type Area, type AreaStKo, type AreaStatus, type AreaStore, type LL } from '../area-geo';
import {
  STAGES,
  STAGE_CLS,
  STAGE_KO,
  STAGE_NOTE,
  areaCenter,
  areaCopy,
  areaDelete,
  areaPatch,
  daysAgo,
  agoKo,
  km2,
  liveStores,
  md,
  mFmt,
  nearestStore,
  overlapMap,
  pyeong,
  shapeScale,
  short,
  storesWithoutTerritory,
} from './lib-n';
import { AreaEditDlg } from './form-n';
import { ConfirmN, IC, Ico, MenuN, MiniShape, StageBar } from './ui-n';

/* =====================================================================
 * 저장한 상권 관리 2차
 *  - 윗부분: 왼쪽 저장한 상권 수 · 단계 막대 · 요약 / 오른쪽 확인할 일 (매출 POS 연동 2차와 같은 짜임)
 *  - 아래: 상권 목록 (시안 A 줄 목록 · 시안 B 단계 칸)
 *  - 고치기 · 복사 · 숨기기 · 지우기 · 내보내기 · 가져오기는 옛 화면과 같은 API
 * ===================================================================== */

const SORTS = [
  { value: 'new', label: '최근 고친 순' },
  { value: 'name', label: '이름순' },
  { value: 'size', label: '넓은 순' },
  { value: 'near', label: '우리 매장과 가까운 순' },
];
type Ring = { name: string; status: AreaStKo; memo: string; pts: LL[] };

export function ManageN({
  areas,
  stores,
  ready,
  onUpsert,
  onDrop,
  onReload,
  onDraw,
  onShow,
}: {
  areas: Area[];
  stores: AreaStore[];
  ready: boolean;
  onUpsert: (a: Area) => void;
  onDrop: (id: string) => void;
  onReload: () => void;
  /** 지도 탭에서 그리기 시작 (매장을 주면 그 매장 영업지역으로) */
  onDraw: (storeId?: string) => void;
  /** 지도 탭에서 이 상권 보기 */
  onShow: (id: string) => void;
}) {
  const variant = useOption('area_list');
  const [q, setQ] = useState('');
  const [fst, setFst] = useState<'' | AreaStatus>('');
  const [sort, setSort] = useState('new');
  const [edit, setEdit] = useState<Area | null>(null);
  const [del, setDel] = useState<Area | null>(null);
  const [imp, setImp] = useState<Ring[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const size = useMemo(() => new Map(areas.map((a) => [a.id, polyArea(a.shape.pts)])), [areas]);
  const near = useMemo(() => new Map(areas.map((a) => [a.id, nearestStore(areaCenter(a), stores)])), [areas, stores]);
  const ov = useMemo(() => overlapMap(areas), [areas]);
  const scale = useMemo(() => shapeScale(areas), [areas]);
  const storeName = (id: string | null) => {
    const s = stores.find((x) => x.id === id);
    return s ? short(s) : '';
  };

  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    const L = areas.filter(
      (a) => (!fst || a.status === fst) && (!k || [a.name, a.memo ?? '', ...a.tags, storeName(a.storeId), stores.find((s) => s.id === a.storeId)?.name ?? ''].join(' ').toLowerCase().includes(k)),
    );
    if (sort === 'name') L.sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    else if (sort === 'size') L.sort((a, b) => (size.get(b.id) ?? 0) - (size.get(a.id) ?? 0));
    else if (sort === 'near') L.sort((a, b) => (near.get(a.id)?.d ?? Infinity) - (near.get(b.id)?.d ?? Infinity));
    else L.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return L;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areas, q, fst, sort, size, near, stores]);

  /* ---------- 내보내기 · 가져오기 (옛 화면과 같은 칸 · 같은 형식) ---------- */
  const csv = () => {
    if (!list.length) return toast('내보낼 상권이 없어요');
    downloadCsv(
      `상권_${new Date().toISOString().slice(0, 10)}`,
      ['이름', '상태', '영업지역 매장', '면적(㎡)', '면적(평)', '중심 위도', '중심 경도', '가까운 매장', '거리(m)', '태그', '메모', '겹치는 상권'],
      list.map((a) => {
        const m2 = size.get(a.id) ?? 0;
        const c = areaCenter(a);
        const n = near.get(a.id);
        return [
          a.name,
          ST_KO[a.status],
          stores.find((s) => s.id === a.storeId)?.name ?? '',
          Math.round(m2),
          Math.round(m2 / 3.3058),
          c[0],
          c[1],
          n?.s.name ?? '',
          n ? Math.round(n.d) : '',
          a.tags.join(' '),
          a.memo ?? '',
          (ov.by.get(a.id) ?? []).map((x) => x.name).join(' '),
        ];
      }),
    );
  };
  const geojson = () => {
    if (!list.length) return toast('내보낼 상권이 없어요');
    const fc = {
      type: 'FeatureCollection',
      features: list.map((a) => ({
        type: 'Feature',
        properties: { name: a.name, status: ST_KO[a.status], color: areaColor(a), tags: a.tags, memo: a.memo ?? '', store: stores.find((s) => s.id === a.storeId)?.name ?? '' },
        // GeoJSON 은 [경도, 위도] 순서이고 고리를 닫는다
        geometry: { type: 'Polygon', coordinates: [[...a.shape.pts, a.shape.pts[0]].map(([la, ln]) => [ln, la])] },
      })),
    };
    downloadText(`상권_${new Date().toISOString().slice(0, 10)}.geojson`, JSON.stringify(fc), 'application/geo+json');
  };
  const readFile = async (f: File) => {
    try {
      const j = JSON.parse(await f.text()) as { type?: string; features?: unknown[] } & Record<string, unknown>;
      const feats = (j.type === 'FeatureCollection' ? j.features : [j]) as {
        properties?: Record<string, unknown>;
        geometry?: { type: string; coordinates: number[][][] | number[][][][] };
      }[];
      const rings: Ring[] = [];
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
      setImp(rings);
    } catch {
      toast('GeoJSON 파일을 읽지 못했어요');
    }
  };
  const doImport = async (rings: Ring[]) => {
    let ok = 0;
    for (const r of rings) {
      await api('areas', { body: { name: r.name, status: ST_KEY[r.status], memo: r.memo, shape: { type: 'poly', pts: r.pts } } })
        .then(() => ok++)
        .catch(() => {});
    }
    toast(`${ok}개를 가져왔어요${ok < rings.length ? ` · ${rings.length - ok}개 실패` : ''}`);
    onReload();
  };

  const topActs =
    acts &&
    createPortal(
      <>
        <button type="button" className="tb-btn" onClick={() => fileRef.current?.click()}>
          <Ico d={IC.up} />
          가져오기
        </button>
        <MenuN
          label="내보내기"
          text={
            <>
              <Ico d={IC.down} />
              내보내기
            </>
          }
          items={[
            { k: 'csv', t: '엑셀(CSV)로 받기', on: csv },
            { k: 'geo', t: 'GeoJSON으로 받기', on: geojson },
          ]}
        />
        <button type="button" className="tb-btn" onClick={() => onDraw()}>
          <Ico d={IC.pen} />
          새 상권 그리기
        </button>
      </>,
      acts,
    );
  const fileIn = (
    <input
      ref={fileRef}
      type="file"
      accept=".geojson,.json,application/geo+json"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) void readFile(f);
        e.target.value = '';
      }}
    />
  );

  if (!ready)
    return (
      <>
        {topActs}
        <SkWrap label="저장한 상권을 불러오는 중">
          <TbPanel className="tb-hero">
            <div className="tb-hero-k">
              <Sk w={120} h={14} />
              <Sk w={96} h={48} r={8} style={{ marginTop: 12 }} />
              <Sk h={8} style={{ marginTop: 24 }} />
              <Sk w="80%" h={12} style={{ marginTop: 16 }} />
            </div>
            <div className="tb-hero-c">
              <Sk w={96} h={18} />
              {[0, 1, 2].map((i) => (
                <Sk key={i} h={40} r={8} style={{ marginTop: 16 }} />
              ))}
            </div>
          </TbPanel>
          <TbPanel>
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="tb-area-skr">
                <Sk w={40} h={40} r={8} />
                <div>
                  <Sk w={i % 2 ? '40%' : '56%'} h={14} />
                  <Sk w="72%" h={12} />
                </div>
              </div>
            ))}
          </TbPanel>
        </SkWrap>
      </>
    );

  if (!areas.length)
    return (
      <>
        {topActs}
        {fileIn}
        <TbPanel>
          <div className="tb-area-empty is-big">
            <p className="t">아직 저장한 상권이 없어요</p>
            <p className="d">지도에 상권 경계를 그려 저장하면 여기서 단계(관심 · 후보 · 확정 · 영업지역)별로 관리해요. GeoJSON 파일로 한꺼번에 가져올 수도 있어요.</p>
            <div className="b">
              <button type="button" className="tb-btn tb-btn-pri" onClick={() => onDraw()}>
                <Ico d={IC.pen} />
                지도에서 첫 상권 그리기
              </button>
              <button type="button" className="tb-btn" onClick={() => fileRef.current?.click()}>
                GeoJSON 가져오기
              </button>
            </div>
          </div>
        </TbPanel>
        {imp ? <ImportConfirm rings={imp} onOk={() => doImport(imp)} onClose={() => setImp(null)} /> : null}
      </>
    );

  const total = areas.reduce((s, a) => s + (size.get(a.id) ?? 0), 0);
  const open = liveStores(stores).filter((s) => s.status === 'OPEN' || s.status === 'CHECK');
  const terrStores = new Set(areas.filter((a) => a.storeId).map((a) => a.storeId)).size;
  const noTerr = storesWithoutTerritory(stores, areas);
  const stale = areas.filter((a) => (a.status === 'CANDIDATE' || a.status === 'WATCH') && daysAgo(a.updatedAt) > 30);
  const hidden = areas.filter((a) => a.hidden);
  const todo = (ov.pairs.length ? 1 : 0) + (noTerr.length ? 1 : 0) + (stale.length ? 1 : 0) + (hidden.length ? 1 : 0);

  const rowMenu = (a: Area) => [
    { k: 'hide', t: a.hidden ? '지도에 다시 보이기' : '지도에서 숨기기', on: () => void areaPatch(a, { hidden: !a.hidden }, a.hidden ? '지도에 다시 보여요' : '지도에서 숨겼어요', onUpsert) },
    { k: 'copy', t: '복사해서 새 상권으로', on: () => void areaCopy(a, onUpsert) },
    { k: 'del', t: '지우기', on: () => setDel(a), dan: true },
  ];
  const ovTag = (a: Area) => {
    const o = ov.by.get(a.id);
    if (!o?.length) return null;
    const risk = a.status === 'TERRITORY' || o.some((x) => x.status === 'TERRITORY');
    return (
      <span className={`tb-lv ${risk ? 'is-risk' : 'is-warn'}`} title={`겹치는 상권: ${o.map((x) => x.name).join(', ')}`}>
        {o.length}곳과 겹침
      </span>
    );
  };

  return (
    <>
      {topActs}
      {fileIn}
      <TbPanel className="tb-hero tb-area-mh">
        <div className="tb-hero-k">
          <p className="tb-hero-l">저장한 상권</p>
          <p className="tb-hero-v">
            {areas.length}
            <span className="tb-u">곳</span>
          </p>
          <p className="tb-hero-d">
            {ov.pairs.length ? <span className="tb-lv is-risk">{ov.pairs.length}쌍이 겹쳐요</span> : <span className="tb-lv is-ok">겹치는 상권 없음</span>}
            <span>관심 · 후보 {areas.filter((a) => a.status === 'WATCH' || a.status === 'CANDIDATE').length}곳을 검토하는 중</span>
          </p>
          <StageBar areas={areas} />
          <dl className="tb-kv">
            <div>
              <dt>전체 넓이</dt>
              <dd>
                <span>겹친 곳 포함</span>
                {km2(total)}
              </dd>
            </div>
            <div>
              <dt>영업지역을 정한 매장</dt>
              <dd>
                <span>문 연 매장 {open.length}곳 중</span>
                {terrStores}곳
              </dd>
            </div>
            <div>
              <dt>지도에서 숨긴 상권</dt>
              <dd>{hidden.length}곳</dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>확인할 일</h2>
            <p>{todo ? `${todo}가지` : '없어요'}</p>
          </header>
          {todo ? (
            <ul className="tb-ptodo">
              {ov.pairs.length ? (
                <li>
                  <div>
                    <span className="tb-lv is-risk">겹침</span>
                    <p className="t">상권 {ov.pairs.length}쌍이 서로 겹쳐요</p>
                    <p className="d">{ov.pairs.slice(0, 3).map(([a, b]) => `${a.name} · ${b.name}`).join(' / ')}</p>
                  </div>
                  <button type="button" className="tb-btn" onClick={() => onShow(ov.pairs[0][0].id)}>
                    지도에서 보기
                  </button>
                </li>
              ) : null}
              {noTerr.length ? (
                <li>
                  <div>
                    <span className="tb-lv is-warn">영업지역</span>
                    <p className="t">영업지역을 아직 안 그린 매장 {noTerr.length}곳</p>
                    <p className="d">매장을 누르면 지도에서 그 매장 둘레에 원을 그려 시작해요</p>
                    <div className="tb-area-chips">
                      {noTerr.map((s) => (
                        <button key={s.id} type="button" className="tb-area-chip" onClick={() => onDraw(s.id)}>
                          {short(s)}
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              ) : null}
              {stale.length ? (
                <li>
                  <div>
                    <span className="tb-lv is-warn">멈춤</span>
                    <p className="t">한 달 넘게 그대로인 후보 · 관심 {stale.length}곳</p>
                    <p className="d">단계를 올리거나 지워서 정리해 주세요</p>
                    <div className="tb-area-chips">
                      {stale.map((a) => (
                        <button key={a.id} type="button" className="tb-area-chip" onClick={() => setEdit(a)}>
                          {a.name}
                          <em>{daysAgo(a.updatedAt)}일 전</em>
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              ) : null}
              {hidden.length ? (
                <li>
                  <div>
                    <span className="tb-lv">숨김</span>
                    <p className="t">지도에서 숨긴 상권 {hidden.length}곳</p>
                    <p className="d">누르면 지도에서 그 상권만 잠깐 보여 줘요</p>
                    <div className="tb-area-chips">
                      {hidden.map((a) => (
                        <button key={a.id} type="button" className="tb-area-chip" onClick={() => onShow(a.id)}>
                          {a.name}
                        </button>
                      ))}
                    </div>
                  </div>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="tb-empty">겹치는 상권도, 영업지역이 없는 매장도 없어요</p>
          )}
        </div>
      </TbPanel>

      <TbPanel className="tb-area-lst">
        <header className="tb-sec-h">
          <h2>상권 목록</h2>
          <p>{list.length === areas.length ? `${areas.length}곳` : `${list.length}곳 · 전체 ${areas.length}곳`}</p>
        </header>
        <div className="tb-area-tbar">
          <span className="tb-area-qi">
            <Ico d={IC.search} />
            <input className="tb-in tb-area-in" aria-label="상권 찾기" placeholder="이름 · 태그 · 메모 · 매장" value={q} onChange={(e) => setQ(e.target.value)} />
          </span>
          {variant === 'a' ? (
            <div className="tb-chips" role="group" aria-label="단계로 거르기">
              <button type="button" className="tb-chip" aria-pressed={!fst} onClick={() => setFst('')}>
                전체
              </button>
              {STAGES.map((s) => (
                <button key={s} type="button" className="tb-chip" aria-pressed={fst === s} onClick={() => setFst(fst === s ? '' : s)}>
                  {STAGE_KO[s]} {areas.filter((a) => a.status === s).length}
                </button>
              ))}
            </div>
          ) : null}
          <span className="tb-grow" />
          <TbSelect label="정렬" value={sort} options={SORTS} onChange={setSort} />
        </div>
        {!list.length ? (
          <div className="tb-area-empty">
            <p className="t">조건에 맞는 상권이 없어요</p>
            <p className="d">찾는 말이나 단계를 바꿔 보세요.</p>
            <button
              type="button"
              className="tb-btn"
              onClick={() => {
                setQ('');
                setFst('');
              }}
            >
              조건 지우기
            </button>
          </div>
        ) : variant === 'b' ? (
          <div className="tb-area-cols">
            {STAGES.map((s) => {
              const L = list.filter((a) => a.status === s);
              return (
                <section key={s} className="tb-area-col">
                  <h3>
                    <i className={`tb-area-sw ${STAGE_CLS[s]}`} />
                    {STAGE_KO[s]}
                    <b>{L.length}</b>
                  </h3>
                  <p className="n">{STAGE_NOTE[s]}</p>
                  {L.length ? (
                    <ul>
                      {L.map((a) => {
                        const n = near.get(a.id);
                        return (
                          <li key={a.id} className={`tb-area-card ${a.hidden ? 'is-off' : ''}`}>
                            <button type="button" className="m" onClick={() => setEdit(a)} title="고치기">
                              <MiniShape a={a} scale={scale} size={32} />
                              <span className="t">{a.name}</span>
                              <span className="d">
                                {km2(size.get(a.id) ?? 0)}
                                {a.storeId ? ` · ${storeName(a.storeId)}` : n ? ` · ${short(n.s)} ${mFmt(n.d)}` : ''}
                              </span>
                            </button>
                            <div className="f">
                              {ovTag(a)}
                              {a.hidden ? <span className="tb-lv">숨김</span> : null}
                              <span className="tb-grow" />
                              <button type="button" className="tb-area-ib2" aria-label={`${a.name} 지도에서 보기`} title="지도에서 보기" onClick={() => onShow(a.id)}>
                                <Ico d={IC.map} />
                              </button>
                              <MenuN label={`${a.name} 더 하기`} items={rowMenu(a)} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="tb-area-none">없어요</p>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <>
            <div className="tb-area-lh" aria-hidden="true">
              <span />
              <span>상권</span>
              <span>넓이</span>
              <span>가까운 우리 매장</span>
              <span>고친 날</span>
              <span />
            </div>
            <ul className="tb-area-ls">
              {list.map((a) => {
                const n = near.get(a.id);
                const m2 = size.get(a.id) ?? 0;
                const d = daysAgo(a.updatedAt);
                return (
                  <li key={a.id} className={`tb-area-li ${a.hidden ? 'is-off' : ''}`}>
                    <MiniShape a={a} scale={scale} size={40} />
                    <div className="n">
                      <p className="t">
                        <span className="nm">{a.name}</span>
                        <span className={`tb-area-stag ${STAGE_CLS[a.status]}`}>
                          <i />
                          {STAGE_KO[a.status]}
                        </span>
                        {a.storeId ? <span className="tb-lv">{storeName(a.storeId)} 영업지역</span> : null}
                        {ovTag(a)}
                        {a.hidden ? <span className="tb-lv">지도에서 숨김</span> : null}
                      </p>
                      <p className="d" title={a.memo ?? undefined}>
                        {[a.tags.map((t) => `#${t}`).join(' '), a.memo].filter(Boolean).join(' · ') || '메모 없음'}
                      </p>
                    </div>
                    <p className="c">
                      <b>{km2(m2)}</b>
                      <span>{pyeong(m2)}</span>
                    </p>
                    <p className="c">
                      <b>{n ? mFmt(n.d) : '—'}</b>
                      <span>{n ? `${short(n.s)}에서` : ''}</span>
                    </p>
                    <p className="c">
                      <b>{agoKo(d)}</b>
                      <span>{md(a.updatedAt)}</span>
                    </p>
                    <div className="a">
                      <button type="button" className="tb-btn" onClick={() => onShow(a.id)}>
                        <Ico d={IC.map} />
                        지도
                      </button>
                      <button type="button" className="tb-btn" onClick={() => setEdit(a)}>
                        고치기
                      </button>
                      <MenuN label={`${a.name} 더 하기`} items={rowMenu(a)} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </TbPanel>

      {edit ? (
        <AreaEditDlg
          area={edit}
          areas={areas}
          stores={stores}
          onClose={() => setEdit(null)}
          onSaved={(a) => {
            onUpsert(a);
            setEdit(null);
          }}
        />
      ) : null}
      {del ? (
        <ConfirmN
          title="상권을 지울까요?"
          body={
            <>
              <b>{del.name}</b>을(를) 지우면 되돌릴 수 없어요. 잠시 안 보이게만 하려면 &lsquo;지도에서 숨기기&rsquo;를 쓰세요.
            </>
          }
          ok="지우기"
          danger
          onOk={() => areaDelete(del, onDrop)}
          onClose={() => setDel(null)}
        />
      ) : null}
      {imp ? <ImportConfirm rings={imp} onOk={() => doImport(imp)} onClose={() => setImp(null)} /> : null}
    </>
  );
}

function ImportConfirm({ rings, onOk, onClose }: { rings: Ring[]; onOk: () => Promise<void>; onClose: () => void }) {
  // 단계 순서는 2차 화면과 같게: 관심 → 후보 → 확정 → 영업지역
  const by = STAGES.map((s) => [STAGE_KO[s], rings.filter((r) => ST_KEY[r.status] === s).length] as const).filter(([, n]) => n);
  return (
    <ConfirmN
      title={`상권 ${rings.length}개를 가져올까요?`}
      body={
        <>
          파일에서 찾은 다각형을 새 상권으로 저장해요 ({by.map(([s, n]) => `${s} ${n}`).join(' · ')}). 단계가 적혀 있지 않으면 후보로 넣어요.
          <ul className="tb-area-impl">
            {rings.slice(0, 5).map((r, i) => (
              <li key={i}>{r.name}</li>
            ))}
            {rings.length > 5 ? <li>외 {rings.length - 5}개</li> : null}
          </ul>
        </>
      }
      ok={`${rings.length}개 가져오기`}
      onOk={onOk}
      onClose={onClose}
    />
  );
}
