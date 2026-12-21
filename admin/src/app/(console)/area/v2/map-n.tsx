'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Sk, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useOperator } from '@/components/openub-login';
import { useOption } from '@/design/options';
import { RADII, centroid, circlePts, loadLeaflet, rLabel, rectPts, type Area, type AreaShape, type AreaStore, type LL, type Leaflet } from '../area-geo';
import type { ObResult } from '../area-openub';
import {
  STAGES,
  STAGE_CLS,
  STAGE_KO,
  areaColorN,
  areaCopy,
  areaDelete,
  areaPatch,
  areasAt,
  dpSimplify,
  esc,
  liveStores,
  nearestStore,
  polyStyle,
  short,
  storesWithin,
  storesWithoutTerritory,
  tok,
  type GeoHit,
  type ObHist,
} from './lib-n';
import { AreaDetail, DrawView, FoundView, HitsView, IdleView, ObErr, ObWait, ResultView, SearchBox, type PlaceCheck, type Tool } from './panel-n';
import { AreaFormN } from './form-n';
import { loadNaverN } from './naver-n';
import { ConfirmN, IC, Ico, PanelHead } from './ui-n';

/* =====================================================================
 * 지도 탭 2차: 지도(주인공) + 옆 패널 한 칸
 *  - 패널은 지금 하는 일 하나만: 처음(상권 · 최근 조회) / 찾은 자리 / 매출 조회 결과 / 고른 상권 / 그리는 중 / 저장
 *  - 바탕 지도는 회색으로 눌러 두고, 우리 매장(주홍 점) · 상권(단계 색)만 색을 쓴다
 *  - 계산 · API 는 옛 화면(area-map.tsx)과 같다: geo/search · geo/openub · geo/openub/jobs · geo/openub/history · areas
 * ===================================================================== */

type Job = { status: string; error: string | null; result: (ObResult & { none?: string }) | null };
interface Ob {
  busy: boolean;
  res: ObResult | null;
  err: string;
  stage: string;
  q: string;
}
const OB0: Ob = { busy: false, res: null, err: '', stage: '', q: '' };
/** 확대 정도: 0 멀리(이름 숨김) · 1 매장 이름 · 2 상권 이름까지 */
const zBucket = (z: number) => (z >= 12 ? 2 : z >= 11 ? 1 : 0);
/** 반경 r 원이 지도 칸에 알맞게 들어오는 확대 단계 (옛 radiusPick 계산) */
function zoomFor(r: number, lat: number, el: HTMLElement | null) {
  const dim = Math.max(200, Math.min(el?.clientWidth ?? 600, el?.clientHeight ?? 600));
  const mpp = (2 * r) / (0.6 * dim);
  return Math.max(7, Math.min(18, Math.floor(Math.log2((156543.03 * Math.cos((lat * Math.PI) / 180)) / mpp))));
}
const icon = (Lf: Leaflet, html: string) => Lf.divIcon({ html, className: 'tb-area-mk', iconSize: null });

export interface ShowReq {
  n: number;
  id: string;
}
export interface DrawReq {
  n: number;
  store?: string;
}

export function MapN({
  active,
  stores,
  areas,
  ready,
  showReq,
  drawReq,
  onUpsert,
  onDrop,
  onManage,
}: {
  /** 지도 탭이 보이는지 (관리 탭으로 가도 지도는 그대로 둔다) */
  active: boolean;
  stores: AreaStore[];
  areas: Area[];
  ready: boolean;
  showReq: ShowReq | null;
  drawReq: DrawReq | null;
  onUpsert: (a: Area) => void;
  onDrop: (id: string) => void;
  onManage: () => void;
}) {
  const layout = useOption('area_layout');
  const variant = useOption('area_result');
  const operator = useOperator();

  // ---- 지도 위 보기 ----
  const [radius, setRadius] = useState(500);
  const [rings, setRings] = useState(true);
  const [labels, setLabels] = useState(true);
  const [zl, setZl] = useState(0);
  const [mapOk, setMapOk] = useState(false);
  const [mapErr, setMapErr] = useState('');
  /** 확대 · 축소 위 자리 (Leaflet 조절 칸). '전체 보기' 버튼을 여기에 그린다 */
  const [zc, setZc] = useState<HTMLElement | null>(null);

  // ---- 그리기 ----
  const [drawing, setDrawing] = useState(false);
  const [tool, setToolS] = useState<Tool>('poly');
  const [pts, setPts] = useState<LL[]>([]);
  const [cc, setCc] = useState<LL | null>(null);
  const [cr, setCr] = useState(500);
  const [freePan, setFreePan] = useState(false);
  const [pending, setPending] = useState<AreaShape | null>(null);
  const [owner, setOwner] = useState('');

  // ---- 고른 상권 ----
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [del, setDel] = useState<Area | null>(null);

  // ---- 찾기 ----
  const [mode, setMode] = useState<'ob' | 'geo'>('ob');
  const [q, setQ] = useState('');
  const [miss, setMiss] = useState('');
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<GeoHit[] | null>(null);
  const [found, setFound] = useState<GeoHit | null>(null);
  const [ob, setOb] = useState<Ob>(OB0);
  const obRun = useRef(0);
  const [hist, setHist] = useState<ObHist[] | null>(null);
  const loadHist = useCallback(() => {
    api<ObHist[]>('geo/openub/history')
      .then(setHist)
      .catch(() => setHist([]));
  }, []);
  useEffect(loadHist, [loadHist]);

  // 제목 줄 오른쪽 자리
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  const mtEl = useRef<HTMLDivElement>(null);
  const wrapEl = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const sideEl = useRef<HTMLElement>(null);
  const L = useRef<Leaflet>(null);
  const map = useRef<Leaflet>(null);
  const G = useRef<Record<'ring' | 'area' | 'found' | 'draw' | 'store', Leaflet> | null>(null);
  const polys = useRef(new Map<string, Leaflet>());
  const focus = useRef<{ id: string | null; prev: { lat: number; lng: number; z: number } | null }>({ id: null, prev: null });
  const st = useRef({ drawing, pending, areas, sel, stores });
  st.current = { drawing, pending, areas, sel, stores };

  // 지도 탭은 화면 아래까지 채운다: 칸 위치를 재서 높이를 정하고, 본문 아래 여백(96px) 중 24px 만 남긴다
  const [fill, setFill] = useState<{ h: number; mb: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    const f = () => {
      const el = mtEl.current;
      if (!el) return;
      const main = el.closest('.tb-main');
      const cs = main ? getComputedStyle(main) : null;
      const pb = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
      const mb = cs ? parseFloat(cs.marginBottom) || 0 : 0;
      const top = el.getBoundingClientRect().top + window.scrollY;
      const h = Math.max(560, Math.floor(window.innerHeight - top - 24 - mb));
      const m = -Math.max(0, pb - 24);
      setFill((o) => (o && o.h === h && o.mb === m ? o : { h, mb: m }));
    };
    f();
    window.addEventListener('resize', f);
    document.fonts?.ready.then(f);
    // 제목 줄 · 탭 줄 높이가 바뀌면 다시 잰다
    const ro = new ResizeObserver(f);
    const head = document.querySelector('.tb-page-h');
    if (head) ro.observe(head);
    const box = mtEl.current?.closest('.tb-area-n');
    for (let e = box?.previousElementSibling; e; e = e.previousElementSibling) ro.observe(e);
    return () => {
      window.removeEventListener('resize', f);
      ro.disconnect();
    };
  }, [active]);

  // 기억해 둔 매장 반경 (옛 화면과 같은 저장 이름)
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem('kk.arR'));
      if (RADII.includes(v)) setRadius(v);
    } catch {}
  }, []);
  // 가맹 개설의 '상권 매출 보기'는 /area?q=주소 로 온다
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('q');
    if (v) setQ(v);
  }, []);

  /* ---------- 지도 만들기: NEXT_PUBLIC_NAVER_MAP_CLIENT_ID 가 있으면 네이버 지도, 없거나 인증 실패면 OpenStreetMap ---------- */
  const [osmOnly, setOsmOnly] = useState(false);
  useEffect(() => {
    let dead = false;
    const el = mapEl.current;
    const key = osmOnly ? '' : (process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID ?? '');
    const fallback = () => {
      if (dead) return;
      toast('네이버 지도 인증에 실패해서 기본 지도로 보여 줘요 (NCP 에 이 주소가 등록됐는지 확인)', 5000);
      setOsmOnly(true);
    };
    (key ? loadNaverN(key, fallback).catch(() => loadLeaflet()) : loadLeaflet())
      .then((Lf) => {
        if (dead || !el) return;
        L.current = Lf;
        const m = Lf.map(el, { zoomControl: false }).setView([37.1, 127.2], 9);
        m.attributionControl.setPrefix(false);
        Lf.control.zoom({ position: 'bottomright', zoomInTitle: '확대', zoomOutTitle: '축소' }).addTo(m);
        // 확대 · 축소 바로 위에 빈 칸을 하나 두고 React 가 '전체 보기' 버튼을 그린다 (지도 조절은 오른쪽 아래 한곳에)
        const Slot = Lf.Control.extend({
          onAdd() {
            const d = Lf.DomUtil.create('div', 'leaflet-bar tb-area-zc');
            Lf.DomEvent.disableClickPropagation(d);
            return d;
          },
        });
        setZc(new Slot({ position: 'bottomright' }).addTo(m).getContainer());
        if (!Lf.naver) Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
        // 겹치는 순서: 매장 반경 < 상권 < 찾은 자리 < 그리는 중
        (
          [
            ['tbRing', 402],
            ['tbArea', 404],
            ['tbFound', 406],
            ['tbDraw', 408],
          ] as const
        ).forEach(([n, z]) => {
          m.createPane(n).style.zIndex = String(z);
        });
        G.current = {
          ring: Lf.layerGroup().addTo(m),
          area: Lf.layerGroup().addTo(m),
          found: Lf.layerGroup().addTo(m),
          draw: Lf.layerGroup().addTo(m),
          store: Lf.layerGroup().addTo(m),
        };
        m.on('click', (e: { latlng: { lat: number; lng: number } }) => clickRef.current(e.latlng.lat, e.latlng.lng));
        m.on('zoomend', () => setZl(zBucket(m.getZoom())));
        map.current = m;
        setZl(zBucket(m.getZoom()));
        setMapOk(true);
      })
      .catch((e: Error) => setMapErr(e.message));
    return () => {
      dead = true;
      setMapOk(false);
      map.current?.remove();
      map.current = null;
      G.current = null;
      setZc(null);
      if (el) el.innerHTML = '';
      didFit.current = false;
    };
  }, [osmOnly]);

  // 칸 크기가 바뀌면(탭 전환 · 메뉴 접기 · 시안 바꾸기) 지도에 알린다
  useEffect(() => {
    const el = wrapEl.current;
    if (!el || !mapOk) return;
    const ro = new ResizeObserver(() => map.current?.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [mapOk]);

  /** 떠 있는 패널(시안 B)에 가리지 않게 여백. 좁은 화면(~860)은 패널이 지도 아래로 내려가니 여백만 */
  const floatOn = useCallback(() => layout === 'b' && !window.matchMedia('(max-width: 860px)').matches, [layout]);
  const pad = useCallback(
    () =>
      floatOn()
        ? { paddingTopLeft: [(sideEl.current?.offsetWidth ?? 360) + 40, 40], paddingBottomRight: [40, 40] }
        : { padding: [40, 40] },
    [floatOn],
  );
  const fitAll = useCallback(
    (animate = true) => {
      const m = map.current;
      const P: LL[] = [...liveStores(stores).map((s) => [s.lat!, s.lng!] as LL), ...areas.filter((a) => !a.hidden).flatMap((a) => a.shape.pts)];
      if (!m || !P.length) return;
      focus.current = { id: null, prev: null };
      m.fitBounds(P, { ...pad(), maxZoom: 13, animate });
    },
    [stores, areas, pad],
  );
  const flyArea = useCallback(
    (a: Area) => {
      if (a.shape.pts.length < 3) return;
      focus.current = { id: null, prev: null };
      map.current?.fitBounds(a.shape.pts, { ...pad(), maxZoom: 16 });
    },
    [pad],
  );
  // 시안 B(떠 있는 패널)는 지도 왼쪽을 가리므로, 보이는 곳 가운데로 오게 중심을 옮겨서 날아간다
  const flyC = (p: LL, z: number) => {
    const m = map.current;
    if (!m) return;
    const dx = floatOn() ? ((sideEl.current?.offsetWidth ?? 360) + 12) / 2 : 0;
    m.flyTo(dx ? m.unproject(m.project(p, z).subtract([dx, 0]), z) : p, z, { duration: 0.6 });
  };
  const flyTo = (p: LL, r: number) => {
    focus.current = { id: null, prev: null };
    flyC(p, Math.max(12, Math.min(17, zoomFor(r, p[0], wrapEl.current))));
  };

  // 처음 한 번: 우리 매장 · 상권이 다 보이게
  const didFit = useRef(false);
  useEffect(() => {
    // 지도 칸이 실제로 보일 때 한 번만 (관리 탭에서 먼저 열렸으면 지도 탭에 올 때)
    if (!mapOk || !active || didFit.current || !stores.length || !ready || !wrapEl.current?.clientWidth) return;
    didFit.current = true;
    map.current?.invalidateSize();
    if (showReq || drawReq || new URLSearchParams(window.location.search).get('q')) return;
    fitAll(false);
  }, [mapOk, active, stores.length, ready, showReq, drawReq, fitAll]);

  /* ---------- 그리기 ---------- */
  const P = useMemo<LL[]>(
    () => (tool === 'circle' ? (cc ? circlePts(cc[0], cc[1], cr) : []) : tool === 'rect' ? (pts.length === 2 ? rectPts(pts[0], pts[1]) : pts.slice()) : pts.slice()),
    [tool, cc, cr, pts],
  );
  const drawReady = tool === 'circle' ? !!cc : tool === 'rect' ? pts.length === 2 : pts.length >= 3;

  // 지도 클릭: 그리는 중일 때만 꼭짓점 · 중심을 찍는다 (저장 폼이 열려 있으면 막는다)
  const clickRef = useRef<(lat: number, lng: number) => void>(() => {});
  clickRef.current = (lat, lng) => {
    if (!drawing || pending) return;
    if (tool === 'circle') setCc([lat, lng]);
    else if (tool === 'rect') setPts((p) => (p.length >= 2 ? [[lat, lng]] : [...p, [lat, lng]]));
    else if (tool === 'free') return;
    else setPts((p) => [...p, [lat, lng]]);
  };

  const startDraw = (t: Tool, opt?: { at?: LL; store?: AreaStore }) => {
    setDrawing(true);
    setFreePan(false);
    setToolS(t);
    setPts([]);
    setCc(null);
    setPending(null);
    setSel(null);
    setEditing(false);
    setOwner(opt?.store?.id ?? '');
    const at: LL | undefined = opt?.store?.lat != null && opt.store.lng != null ? [opt.store.lat, opt.store.lng] : opt?.at;
    if (t === 'circle' && at) {
      const r = radius >= 300 ? radius : 500;
      setCc(at);
      setCr(r);
      flyTo(at, r);
    }
  };
  const stopDraw = () => {
    setDrawing(false);
    setPts([]);
    setCc(null);
    setPending(null);
    setOwner('');
  };
  const setTool = (t: Tool) => {
    setToolS(t);
    setPts([]);
    if (t !== 'circle') setCc(null);
  };

  /* ---------- 매장 점 · 반경 ---------- */
  const storeFocusRef = useRef<(s: AreaStore) => void>(() => {});
  storeFocusRef.current = (s) => {
    const m = map.current;
    if (drawing || !m || s.lat == null || s.lng == null) return;
    const f = focus.current;
    if (f.id === s.id && f.prev) {
      const v = f.prev;
      focus.current = { id: null, prev: null };
      m.flyTo([v.lat, v.lng], v.z, { duration: 0.6 });
      return;
    }
    if (!f.id) {
      const c = m.getCenter();
      f.prev = { lat: c.lat, lng: c.lng, z: m.getZoom() };
    }
    f.id = s.id;
    flyC([s.lat, s.lng], 15);
    toast(`${s.name}${s.address ? ` · ${s.address.replace(/^(경기도|경기|충청북도|충북|서울)\s*/, '')}` : ''} · 한 번 더 누르면 원래 화면`, 3500);
  };
  useEffect(() => {
    const Lf = L.current,
      g = G.current;
    if (!mapOk || !Lf || !g) return;
    g.store.clearLayers();
    g.ring.clearLayers();
    const mark = tok('--tb-mark');
    for (const s of stores) {
      if (s.lat == null || s.lng == null) continue;
      const cls = s.status === 'CLOSED' ? 'is-closed' : s.status === 'PREPARING' ? 'is-prep' : 'is-open';
      const note = s.status === 'CLOSED' ? '폐업' : s.status === 'PREPARING' ? '오픈 준비' : s.type === 'DIRECT' ? '직영' : '';
      const mk = Lf.marker([s.lat, s.lng], {
        icon: icon(Lf, `<span class="tb-area-pin ${cls}"><i></i><b>${esc(short(s))}${note ? `<em>${note}</em>` : ''}</b></span>`),
        keyboard: false,
        zIndexOffset: s.status === 'CLOSED' ? -200 : 0,
      });
      mk.bindTooltip(`${esc(short(s))}${note ? ` · ${note}` : ''}`, { direction: 'top', offset: [0, -8], className: 'tb-area-tt is-st' });
      // 그리는 중에 매장 점을 누르면 그 자리에 꼭짓점을 찍는다
      mk.on('click', () => (st.current.drawing ? clickRef.current(s.lat!, s.lng!) : storeFocusRef.current(s)));
      g.store.addLayer(mk);
      if (rings && s.status !== 'CLOSED')
        g.ring.addLayer(Lf.circle([s.lat, s.lng], { pane: 'tbRing', radius, color: mark, weight: 1, opacity: 0.7, dashArray: '4 4', fillColor: mark, fillOpacity: 0.04, interactive: false }));
    }
  }, [mapOk, stores, rings, radius]);

  // 반경 버튼: 고른 반경 원이 화면에 꼭 맞게 확대 (확대한 매장, 없으면 화면 가운데에서 가장 가까운 매장 기준 · 옛 화면과 같다)
  const radiusPick = (r: number) => {
    setRadius(r);
    setRings(true);
    try {
      localStorage.setItem('kk.arR', String(r));
    } catch {}
    setTimeout(() => {
      const m = map.current;
      if (!m) return;
      const ctr = m.getCenter();
      const v = { lat: ctr.lat as number, lng: ctr.lng as number, z: m.getZoom() as number };
      let c: LL | null = null;
      const fs = stores.find((s) => s.id === focus.current.id);
      if (fs?.lat != null && fs.lng != null) c = [fs.lat, fs.lng];
      else {
        const S = liveStores(stores);
        const d = (s: AreaStore) => (s.lat! - v.lat) ** 2 + ((s.lng! - v.lng) * Math.cos((v.lat * Math.PI) / 180)) ** 2;
        const n = S.sort((a, b) => d(a) - d(b))[0];
        if (n) {
          c = [n.lat!, n.lng!];
          if (!focus.current.id) focus.current.prev = v;
          focus.current.id = n.id;
        }
      }
      if (!c) c = [v.lat, v.lng];
      flyC(c, zoomFor(r, c[0], wrapEl.current));
    }, 60);
  };

  /* ---------- 저장한 상권 ---------- */
  const pickRef = useRef<(id: string, fly: boolean) => void>(() => {});
  pickRef.current = (id, fly) => {
    const a = st.current.areas.find((x) => x.id === id);
    if (!a) return;
    setSel(id);
    setEditing(false);
    setHover(null);
    if (fly) flyArea(a);
  };
  useEffect(() => {
    const Lf = L.current,
      g = G.current;
    if (!mapOk || !Lf || !g) return;
    g.area.clearLayers();
    polys.current.clear();
    for (const a of areas) {
      if (a.shape.pts.length < 3 || (a.hidden && a.id !== sel)) continue;
      const pg = Lf.polygon(a.shape.pts, { pane: 'tbArea', ...polyStyle(a, a.id === sel, false) });
      pg.bindTooltip(`${esc(a.name)} · ${STAGE_KO[a.status]}`, { sticky: true, direction: 'top', offset: [0, -8], className: 'tb-area-tt' });
      pg.on('click', () => !st.current.drawing && pickRef.current(a.id, false));
      pg.on('mouseover', () => !st.current.drawing && setHover(a.id));
      pg.on('mouseout', () => setHover((h) => (h === a.id ? null : h)));
      g.area.addLayer(pg);
      polys.current.set(a.id, pg);
      const cls = `${STAGE_CLS[a.status]}${a.id === sel ? ' is-on' : ''}`;
      const col = areaColorN(a);
      const pick = () => !st.current.drawing && pickRef.current(a.id, (map.current?.getZoom() ?? 0) < 12);
      // 멀리서 볼 때 자리 표시: 작은 네모 (매장에 딸린 영업지역은 매장 점이 대신한다)
      if (!a.storeId) {
        const dot = Lf.marker(a.center ?? centroid(a.shape.pts), {
          icon: icon(Lf, `<span class="tb-area-adot ${cls}" style="--c:${col}"></span>`),
          keyboard: false,
        });
        dot.bindTooltip(`${esc(a.name)} · ${STAGE_KO[a.status]}`, { direction: 'top', offset: [0, -8], className: 'tb-area-tt is-ar' });
        dot.on('click', pick);
        dot.on('mouseover', () => !st.current.drawing && setHover(a.id));
        dot.on('mouseout', () => setHover((h) => (h === a.id ? null : h)));
        g.area.addLayer(dot);
      }
      // 가까이 볼 때 이름표: 면 위쪽 가운데 (가운데에 있는 매장 점을 가리지 않게)
      const lats = a.shape.pts.map((p) => p[0]),
        lngs = a.shape.pts.map((p) => p[1]);
      const lab = Lf.marker([Math.max(...lats), (Math.min(...lngs) + Math.max(...lngs)) / 2], {
        icon: icon(Lf, `<span class="tb-area-alab ${cls}" style="--c:${col}">${esc(a.name)}</span>`),
        keyboard: false,
      });
      lab.on('click', pick);
      g.area.addLayer(lab);
    }
    if (sel) polys.current.get(sel)?.bringToFront();
  }, [mapOk, areas, sel]);
  // 목록에 마우스를 올리면 지도 면도 같이 진하게
  useEffect(() => {
    polys.current.forEach((pg, id) => {
      const a = st.current.areas.find((x) => x.id === id);
      if (a) pg.setStyle(polyStyle(a, id === st.current.sel, id === hover));
    });
    if (hover) polys.current.get(hover)?.bringToFront();
    else if (st.current.sel) polys.current.get(st.current.sel)?.bringToFront();
  }, [hover]);

  /* ---------- 찾은 자리 · 그리는 중 ---------- */
  useEffect(() => {
    const Lf = L.current,
      g = G.current;
    if (!mapOk || !Lf || !g) return;
    g.found.clearLayers();
    if (!found) return;
    const ink = tok('--tb-text');
    g.found.addLayer(Lf.circle([found.lat, found.lng], { pane: 'tbFound', radius, color: ink, weight: 1.5, opacity: 0.8, dashArray: '4 4', fillColor: ink, fillOpacity: 0.04, interactive: false }));
    g.found.addLayer(
      Lf.marker([found.lat, found.lng], {
        icon: icon(Lf, `<span class="tb-area-fpin"><i></i><b>${esc(found.name || found.address)}</b></span>`),
        keyboard: false,
        interactive: false,
        zIndexOffset: 1000,
      }),
    );
  }, [mapOk, found, radius]);
  useEffect(() => {
    const Lf = L.current,
      g = G.current;
    if (!mapOk || !Lf || !g) return;
    g.draw.clearLayers();
    if (!drawing) return;
    const ink = tok('--tb-text');
    if (P.length > 2)
      g.draw.addLayer(Lf.polygon(P, { pane: 'tbDraw', color: ink, weight: 2, dashArray: pending ? undefined : '6 4', fillColor: ink, fillOpacity: 0.08, interactive: false }));
    else if (P.length) g.draw.addLayer(Lf.polyline(P, { pane: 'tbDraw', color: ink, weight: 2, dashArray: '6 4', interactive: false }));
    if (!pending)
      (tool === 'circle' ? (cc ? [cc] : []) : tool === 'free' ? [] : pts).forEach((p) =>
        g.draw.addLayer(Lf.marker(p, { icon: icon(Lf, '<span class="tb-area-vtx"></span>'), keyboard: false, interactive: false })),
      );
  }, [mapOk, drawing, pending, P, tool, cc, pts]);

  // 자유 그리기: 지도 위에 투명한 판을 깔고 끈 선을 상권 경계로 바꾼다 (옛 화면과 같은 방법)
  useEffect(() => {
    const el = wrapEl.current;
    if (!el || !drawing || pending || tool !== 'free' || !mapOk) return;
    const ov = document.createElement('div');
    ov.className = 'tb-area-free';
    ov.innerHTML = `<svg width="100%" height="100%"><polyline fill="rgba(18,22,28,.06)" stroke="${tok('--tb-text')}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points=""/></svg>`;
    el.appendChild(ov);
    const pl = ov.querySelector('polyline')!;
    let D: [number, number][] | null = null;
    const pos = (e: PointerEvent): [number, number] => {
      const r = ov.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const draw = () => pl.setAttribute('points', (D || []).map((p) => p.join(',')).join(' '));
    ov.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        ov.setPointerCapture(e.pointerId);
      } catch {}
      D = [pos(e)];
      draw();
    });
    ov.addEventListener('pointermove', (e) => {
      if (!D) return;
      const p = pos(e),
        last = D[D.length - 1];
      if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 3) return;
      D.push(p);
      draw();
    });
    const end = () => {
      if (!D) return;
      const raw = D;
      D = null;
      draw();
      if (raw.length < 8) return toast('조금 더 크게 한 바퀴 그려 주세요');
      let S = dpSimplify(raw, 4);
      if (S.length > 120) S = dpSimplify(raw, 8);
      const LLs = S.map((p) => {
        const ll = map.current.containerPointToLatLng(p);
        return [ll.lat, ll.lng] as LL;
      });
      if (LLs.length < 3) return toast('다시 그려 주세요');
      setPts(LLs);
    };
    ov.addEventListener('pointerup', end);
    ov.addEventListener('pointercancel', end);
    ov.style.pointerEvents = freePan ? 'none' : 'auto';
    return () => ov.remove();
  }, [drawing, pending, tool, freePan, mapOk]);

  /* ---------- 찾기: 주변 매출(오픈업) · 위치 ---------- */
  const goHit = (h: GeoHit) => {
    setFound(h);
    setHits(null);
    flyTo([h.lat, h.lng], radius);
  };
  const locate = async (text: string) => {
    const t = text.trim();
    if (!t) return setMiss('찾을 주소나 장소를 넣어 주세요');
    if (busy) return;
    setBusy(true);
    setMiss('');
    try {
      const list = await api<GeoHit[]>(`geo/search?q=${encodeURIComponent(t)}`);
      if (!list.length) return setMiss('찾는 곳이 없어요. 주소를 조금 더 자세히 넣어 주세요');
      ++obRun.current;
      setOb(OB0);
      setSel(null);
      setEditing(false);
      if (list.length === 1) goHit(list[0]);
      else {
        setFound(null);
        setHits(list);
      }
    } catch (e) {
      setMiss((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 매장 이름 · 주소 → 오픈업 건물 추정 월매출 (조회를 맡기고 끝날 때까지 몇 초마다 묻는다)
  const obLookup = async (text: string) => {
    const t = text.trim();
    if (!t) return setMiss('매장 이름이나 주소를 넣어 주세요');
    if (ob.busy) return;
    const run = ++obRun.current;
    const set = (v: Partial<Ob>) => run === obRun.current && setOb((o) => ({ ...o, ...v }));
    setMiss('');
    setHits(null);
    setSel(null);
    setEditing(false);
    setOb({ busy: true, res: null, err: '', stage: '위치를 찾는 중이에요', q: t });
    try {
      const job = await api<{ jobId: string; place: string; lat: number; lng: number }>(`geo/openub?q=${encodeURIComponent(t)}`);
      if (run !== obRun.current) return;
      setFound({ name: t, address: job.place, lat: job.lat, lng: job.lng, kind: 'place' });
      flyTo([job.lat, job.lng], radius);
      const until = Date.now() + 3 * 60_000;
      while (run === obRun.current) {
        const s = await api<Job>(`geo/openub/jobs/${job.jobId}`);
        if (s.status === 'DONE') {
          if (!s.result || s.result.none) set({ busy: false, err: s.result?.none ?? '결과가 비어 있어요' });
          else set({ busy: false, res: s.result });
          loadHist();
          return;
        }
        if (s.status === 'FAILED' || s.status === 'CANCELED') {
          loadHist();
          return set({ busy: false, err: s.error || '오픈업 조회에 실패했어요' });
        }
        if (Date.now() > until) return set({ busy: false, err: '3분 안에 오픈업 조회가 끝나지 않았어요. 잠시 뒤 다시 조회해 주세요' });
        set({ stage: s.status === 'QUEUED' ? '조회 차례를 기다리는 중이에요 (길면 30초)' : '오픈업에서 이 건물을 찾는 중이에요' });
        await new Promise((r) => setTimeout(r, 2500));
      }
    } catch (e) {
      set({ busy: false, err: (e as Error).message });
    }
  };
  // 지난 조회 결과를 다시 연다 (오픈업에 다시 묻지 않는다)
  const obOpen = async (h: ObHist) => {
    if (ob.busy) return;
    const run = ++obRun.current;
    try {
      const s = await api<Job>(`geo/openub/jobs/${h.id}`);
      if (run !== obRun.current) return;
      setHits(null);
      setSel(null);
      setEditing(false);
      setMiss('');
      if (s.status !== 'DONE' || !s.result || s.result.none) return setOb({ ...OB0, err: s.error || s.result?.none || '이 조회는 결과가 없어요', q: h.q });
      const r = s.result;
      setQ(h.q);
      setMode('ob');
      setOb({ ...OB0, res: r, q: h.q });
      setFound({ name: h.q, address: r.place, lat: r.lat, lng: r.lng, kind: 'place' });
      flyTo([r.lat, r.lng], radius);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const closeOb = () => {
    ++obRun.current;
    setOb(OB0);
    setFound(null);
  };
  const go = () => (mode === 'ob' ? void obLookup(q) : void locate(q));
  // 가맹 개설에서 주소를 들고 왔으면 지도가 뜬 뒤 한 번 조회해 준다
  const autoQ = useRef(true);
  useEffect(() => {
    if (!mapOk || !autoQ.current) return;
    autoQ.current = false;
    const v = new URLSearchParams(window.location.search).get('q');
    if (v) void obLookup(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOk]);

  /* ---------- 관리 탭에서 온 요청: 지도에서 보기 · 새로 그리기 ---------- */
  const doneShow = useRef(0);
  useEffect(() => {
    if (!mapOk || !showReq || doneShow.current === showReq.n) return;
    const a = areas.find((x) => x.id === showReq.id);
    if (!a) return;
    doneShow.current = showReq.n;
    if (drawing) stopDraw();
    pickRef.current(a.id, false);
    // 탭이 막 보인 참이면 지도 크기를 먼저 맞춘다
    setTimeout(() => {
      map.current?.invalidateSize();
      flyArea(a);
    }, 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOk, showReq, areas]);
  const doneDraw = useRef(0);
  useEffect(() => {
    if (!mapOk || !drawReq || doneDraw.current === drawReq.n) return;
    doneDraw.current = drawReq.n;
    const s = drawReq.store ? stores.find((x) => x.id === drawReq.store) : undefined;
    setTimeout(() => {
      map.current?.invalidateSize();
      if (s) startDraw('circle', { store: s });
      else startDraw('poly');
    }, 60);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOk, drawReq, stores]);

  /* ---------- 옆 패널: 지금 하는 일 하나 ---------- */
  const selA = sel ? (areas.find((a) => a.id === sel) ?? null) : null;
  const pt: LL | null = ob.res ? [ob.res.lat, ob.res.lng] : found ? [found.lat, found.lng] : null;
  const check = useMemo<PlaceCheck | null>(
    () => (pt ? { near: nearestStore(pt, stores), inside: areasAt(pt, areas), within: storesWithin(pt, radius, stores) } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pt?.[0], pt?.[1], stores, areas, radius],
  );
  const noTerr = useMemo(() => storesWithoutTerritory(stores, areas), [stores, areas]);
  const ownerStore = stores.find((s) => s.id === owner);
  const drawHere = () => pt && startDraw('circle', { at: pt });

  let view: ReactNode;
  let searchOn = true;
  if (pending) {
    searchOn = false;
    view = (
      <AreaFormN
        key="new"
        shape={pending}
        areas={areas}
        stores={stores}
        nextNo={areas.length + 1}
        defOwner={owner}
        onClose={() => setPending(null)}
        onSaved={(a) => {
          onUpsert(a);
          stopDraw();
          setSel(a.id);
          flyArea(a);
        }}
        head={<PanelHead k="새 상권 저장" title="이름과 단계를 정해 주세요" sub="지도에 그린 모양 그대로 저장해요" onBack={() => setPending(null)} backLabel="그리기로 돌아가기" />}
      />
    );
  } else if (drawing) {
    searchOn = false;
    view = (
      <DrawView
        tool={tool}
        setTool={setTool}
        P={P}
        nPts={pts.length}
        cr={cr}
        setCr={setCr}
        freePan={freePan}
        setFreePan={setFreePan}
        ready={drawReady}
        areas={areas}
        stores={stores}
        ownerName={ownerStore ? short(ownerStore) : ''}
        onUndo={() => setPts((p) => p.slice(0, -1))}
        onReset={() => {
          setPts([]);
          setCc(null);
        }}
        onStop={stopDraw}
        onDone={() => drawReady && setPending({ type: tool, pts: P, ...(tool === 'circle' && cc ? { c: cc, r: cr } : {}) })}
      />
    );
  } else if (selA && editing) {
    searchOn = false;
    view = (
      <AreaFormN
        key={selA.id}
        shape={selA.shape}
        area={selA}
        areas={areas}
        stores={stores}
        onClose={() => setEditing(false)}
        onSaved={(a) => {
          onUpsert(a);
          setEditing(false);
        }}
        head={<PanelHead k="상권 고치기" title={selA.name} onBack={() => setEditing(false)} backLabel="상권 정보로 돌아가기" />}
      />
    );
  } else if (selA) {
    view = (
      <AreaDetail
        a={selA}
        areas={areas}
        stores={stores}
        onBack={() => setSel(null)}
        onEdit={() => setEditing(true)}
        onHide={() => void areaPatch(selA, { hidden: !selA.hidden }, selA.hidden ? '지도에 다시 보여요' : '지도에서 숨겼어요', onUpsert)}
        onCopy={() =>
          void areaCopy(selA, onUpsert).then((c) => {
            if (c) setSel(c.id);
          })
        }
        onDelete={() => setDel(selA)}
        onManage={onManage}
      />
    );
  } else if (ob.busy) {
    view = <ObWait q={ob.q} stage={ob.stage} onClose={closeOb} />;
  } else if (ob.err) {
    view = <ObErr q={ob.q} err={ob.err} operator={operator} onClose={closeOb} onRetry={() => void obLookup(ob.q || q)} />;
  } else if (ob.res && check) {
    view = (
      <ResultView
        r={ob.res}
        variant={variant}
        check={check}
        radius={radius}
        onClose={closeOb}
        onAlt={(a) => {
          setQ(a);
          void obLookup(a);
        }}
        onDrawHere={drawHere}
      />
    );
  } else if (hits) {
    view = <HitsView hits={hits} onPick={goHit} onClose={() => setHits(null)} />;
  } else if (found && check) {
    view = (
      <FoundView
        found={found}
        check={check}
        radius={radius}
        onClose={() => setFound(null)}
        onLookup={() => {
          const t = found.name || found.address;
          setQ(t);
          setMode('ob');
          void obLookup(t);
        }}
        onDrawHere={drawHere}
      />
    );
  } else {
    view = (
      <IdleView
        areas={areas}
        stores={stores}
        ready={ready}
        hist={hist}
        noTerr={noTerr}
        hoverId={hover}
        onPick={(id) => pickRef.current(id, true)}
        onHover={setHover}
        onDrawFor={(s) => startDraw('circle', { store: s })}
        onDraw={() => startDraw('poly')}
        onManage={onManage}
        onOpenHist={(h) => void obOpen(h)}
      />
    );
  }

  const guide =
    tool === 'circle'
      ? cc
        ? '지도를 다시 누르면 원의 중심이 옮겨 가요'
        : '지도에서 원의 중심을 누르세요'
      : tool === 'rect'
        ? pts.length === 2
          ? '다시 누르면 처음부터 두 모서리를 찍어요'
          : `지도에서 사각형의 두 모서리를 차례로 누르세요 (${pts.length}/2)`
        : tool === 'free'
          ? freePan
            ? '지도를 옮기거나 확대한 뒤 패널에서 ‘그리기’로 돌아오세요'
            : '마우스를 누른 채 경계를 따라 한 바퀴 그리세요'
          : pts.length < 3
            ? `지도를 눌러 꼭짓점을 찍으세요 · ${pts.length}점 (3점부터 면이 돼요)`
            : `${pts.length}점 · 더 찍거나 패널에서 ‘완료 · 저장’을 누르세요`;

  return (
    <div
      ref={mtEl}
      className={`tb-area-mt ${layout === 'b' ? 'is-float' : 'is-side'}`}
      hidden={!active}
      style={fill ? { height: fill.h, marginBottom: fill.mb } : undefined}
    >
      {acts && active && !drawing
        ? createPortal(
            <button type="button" className="tb-btn" onClick={() => startDraw('poly')}>
              <Ico d={IC.pen} />
              상권 그리기
            </button>,
            acts,
          )
        : null}
      <div ref={wrapEl} className={`tb-area-mapw z${zl}${labels ? ' show-lab' : ''}${drawing && !pending ? ' is-draw' : ''}`}>
        <div ref={mapEl} className="tb-area-map" role="application" aria-label="상권 지도" />
        {!mapOk && !mapErr ? <Sk className="tb-area-msk" w="100%" h="100%" r={0} /> : null}
        {mapErr ? (
          <div className="tb-area-merr">
            <p>{mapErr}</p>
            <button type="button" className="tb-btn" onClick={() => window.location.reload()}>
              다시 불러오기
            </button>
          </div>
        ) : null}
        {mapOk ? (
          <>
            <div className="tb-area-ctl" role="group" aria-label="지도에 보일 것">
              <span className="l">매장 반경</span>
              <div className="tb-chips" role="group" aria-label="매장 반경">
                <button type="button" className="tb-chip" aria-pressed={!rings} onClick={() => setRings(false)}>
                  끔
                </button>
                {RADII.map((r) => (
                  <button key={r} type="button" className="tb-chip" aria-pressed={rings && radius === r} onClick={() => radiusPick(r)}>
                    {rLabel(r)}
                  </button>
                ))}
              </div>
              <span className="sep" />
              <button type="button" className="tb-area-tg" aria-pressed={labels} title="확대하면 상권 이름이 보여요" onClick={() => setLabels((v) => !v)}>
                상권 이름
              </button>
            </div>
            {zc
              ? createPortal(
                  <button type="button" className="tb-area-zfit" aria-label="전체 보기" title="전체 보기 · 우리 매장과 상권이 다 보이게" onClick={() => fitAll()}>
                    <Ico d={IC.fit} size={18} />
                  </button>,
                  zc,
                )
              : null}
            <div className="tb-area-lg" aria-label="지도 범례">
              <span>
                <i className="tb-area-lgk is-open" />
                운영 매장
              </span>
              <span>
                <i className="tb-area-lgk is-prep" />
                오픈 준비
              </span>
              <span>
                <i className="tb-area-lgk is-closed" />
                폐업
              </span>
              <span className="sep" />
              {STAGES.map((s) => (
                <span key={s}>
                  <i className={`tb-area-lgk is-ln ${STAGE_CLS[s]}`} />
                  {STAGE_KO[s]}
                </span>
              ))}
            </div>
            {drawing && !pending ? (
              <p className="tb-area-hud" role="status">
                {guide}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
      <aside ref={sideEl} className="tb-area-side" aria-label="상권 패널">
        {searchOn ? (
          <SearchBox
            mode={mode}
            setMode={(m) => {
              setMode(m);
              setMiss('');
            }}
            q={q}
            setQ={(v) => {
              setQ(v);
              setMiss('');
            }}
            onGo={go}
            busy={mode === 'ob' ? ob.busy : busy}
            miss={miss}
          />
        ) : null}
        {view}
      </aside>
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
          onOk={async () => {
            if (await areaDelete(del, onDrop)) setSel(null);
          }}
          onClose={() => setDel(null)}
        />
      ) : null}
    </div>
  );
}
