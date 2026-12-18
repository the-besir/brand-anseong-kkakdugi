'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Sk, SkList, toast, ChipBar } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { AreaEdit } from './area-edit';
import { OpenubLogin, openubExpired, useOperator } from '@/components/openub-login';
import { obWon, OpenubResult, type ObResult } from './area-openub';
import { loadNaverAsLeaflet } from './area-naver';
import {
  RADII,
  ST_KO,
  areaColor,
  areaFmt,
  circlePts,
  loadLeaflet,
  perim,
  polyArea,
  rLabel,
  rectPts,
  type Area,
  type AreaShape,
  type AreaStore,
  type LL,
  type Leaflet,
} from './area-geo';

type Tool = 'free' | 'poly' | 'circle' | 'rect';
const TOOLS: [Tool, string, string][] = [
  ['free', '✍️ 자유', '마우스로 끌어서 그리기'],
  ['poly', '✏️ 다각형', '꼭짓점을 찍어 경계 그리기'],
  ['circle', '⭕ 원', '중심 + 반경'],
  ['rect', '▭ 사각형', '두 모서리'],
];

/** 서버 geo/search (카카오 로컬) 결과 하나 */
interface GeoHit {
  name: string;
  address: string;
  lat: number;
  lng: number;
  kind: 'address' | 'place';
}

/* 자유 그리기 선을 꼭짓점 몇 개로 줄인다 (Douglas-Peucker) */
function dpSimplify(P: [number, number][], tol: number) {
  if (P.length < 3) return P;
  const d2 = (p: number[], a: number[], b: number[]) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1];
    const L2 = dx * dx + dy * dy;
    let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const x = a[0] + t * dx - p[0],
      y = a[1] + t * dy - p[1];
    return x * x + y * y;
  };
  const keep = new Array(P.length).fill(false);
  keep[0] = keep[P.length - 1] = true;
  const st: [number, number][] = [[0, P.length - 1]];
  while (st.length) {
    const [i, j] = st.pop()!;
    let mx = 0,
      k = -1;
    for (let m = i + 1; m < j; m++) {
      const v = d2(P[m], P[i], P[j]);
      if (v > mx) {
        mx = v;
        k = m;
      }
    }
    if (k > 0 && mx > tol * tol) {
      keep[k] = true;
      st.push([i, k], [k, j]);
    }
  }
  return P.filter((_, i) => keep[i]);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** 지도 · 상권 그리기 (기존 본사앱 viewArea 지도 탭) */
export function AreaMap({
  stores,
  areas,
  showId,
  drawReq,
  onUpsert,
  onManage,
}: {
  stores: AreaStore[];
  areas: Area[];
  showId: string | null;
  drawReq: number;
  onUpsert: (a: Area) => void;
  onManage: () => void;
}) {
  const [radius, setRadius] = useState(500);
  const [labels, setLabels] = useState(true);
  const [rings, setRings] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [tool, setToolS] = useState<Tool>('poly');
  const [pts, setPts] = useState<LL[]>([]);
  const [cc, setCc] = useState<LL | null>(null);
  const [cr, setCr] = useState(500);
  const [freePan, setFreePan] = useState(false);
  const [pending, setPending] = useState<AreaShape | null>(null);
  const [editing, setEditing] = useState<Area | null>(null);
  const [q, setQ] = useState('');
  // 가맹 개설의 '상권 매출 보기'는 /area?q=주소 로 온다. 검색칸을 채워 둔다
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('q');
    if (v) setQ(v);
  }, []);
  const [aq, setAq] = useState('');
  const [mapOk, setMapOk] = useState(false);
  // 주소 검색: 후보가 여럿이면 고르게 하고, 고른 곳은 지도에 핀으로 표시
  const [hits, setHits] = useState<{ from: 'q' | 'aq'; list: GeoHit[] } | null>(null);
  const [found, setFound] = useState<GeoHit | null>(null);
  const [busy, setBusy] = useState(false);
  // 오픈업 매출 바로 조회
  const [ob, setOb] = useState<{ busy: boolean; res: ObResult | null; err: string; stage: string }>({ busy: false, res: null, err: '', stage: '' });
  const operator = useOperator();
  const obRun = useRef(0);
  // 조회 기록 (서버 geo/openub/history, 최근 30건 · 1년 보관)
  const [obHist, setObHist] = useState<ObHist[] | null>(null);
  const loadHist = useCallback(() => {
    api<ObHist[]>('geo/openub/history')
      .then(setObHist)
      .catch(() => setObHist([]));
  }, []);
  useEffect(loadHist, [loadHist]);
  // 가맹 개설에서 주소를 들고 왔으면 지도가 뜬 뒤 한 번 찾아 준다
  const autoQ = useRef(true);
  useEffect(() => {
    if (!mapOk || !autoQ.current) return;
    autoQ.current = false;
    const v = new URLSearchParams(window.location.search).get('q');
    if (v) void obLookup(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOk]);

  const mapEl = useRef<HTMLDivElement>(null);
  const L = useRef<Leaflet>(null);
  const map = useRef<Leaflet>(null);
  const layers = useRef<Leaflet[]>([]);
  const focus = useRef<{ id: string | null; prev: { lat: number; lng: number; z: number } | null }>({ id: null, prev: null });
  const st = useRef({ drawing, tool, stores });
  st.current = { drawing, tool, stores };

  // 기억해 둔 매장 반경
  useEffect(() => {
    try {
      const v = Number(localStorage.getItem('kk.arR'));
      if (RADII.includes(v)) setRadius(v);
    } catch {}
  }, []);

  // 지도 만들기: NEXT_PUBLIC_NAVER_MAP_CLIENT_ID 가 있으면 네이버 지도, 없거나 인증 실패면 OpenStreetMap
  const [prov, setProv] = useState<'naver' | 'osm' | null>(null);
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
    (key ? loadNaverAsLeaflet(key, fallback).catch(() => loadLeaflet()) : loadLeaflet())
      .then((Lf) => {
        if (dead || !el) return;
        L.current = Lf;
        const c0: LL = st.current.stores.some((s) => s.lat) ? [37.1, 127.2] : [37.2, 127.1];
        const m = Lf.map(el, { zoomControl: true }).setView(c0, 9);
        if (!Lf.naver) Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
        m.on('click', (e: { latlng: { lat: number; lng: number } }) => clickRef.current(e.latlng.lat, e.latlng.lng));
        map.current = m;
        layers.current = [];
        setProv(Lf.naver ? 'naver' : 'osm');
        setMapOk(true);
      })
      .catch((e: Error) => toast(e.message));
    return () => {
      dead = true;
      setMapOk(false);
      map.current?.remove();
      map.current = null;
      if (el) el.innerHTML = '';
    };
  }, [osmOnly]);

  const drawPts = useCallback((): LL[] => {
    if (tool === 'circle') return cc ? circlePts(cc[0], cc[1], cr) : [];
    if (tool === 'rect') return pts.length === 2 ? rectPts(pts[0], pts[1]) : pts.slice();
    return pts.slice();
  }, [tool, cc, cr, pts]);
  const drawReady = tool === 'circle' ? !!cc : tool === 'rect' ? pts.length === 2 : pts.length >= 3;

  // 지도 클릭: 그리는 중일 때만 꼭짓점 · 중심을 찍는다
  const clickRef = useRef<(lat: number, lng: number) => void>(() => {});
  clickRef.current = (lat, lng) => {
    if (!drawing) return;
    if (tool === 'circle') setCc([lat, lng]);
    else if (tool === 'rect') setPts((p) => (p.length >= 2 ? [[lat, lng]] : [...p, [lat, lng]]));
    else if (tool === 'free') return;
    else setPts((p) => [...p, [lat, lng]]);
  };

  // 매장 핀 · 반경 · 그리는 중인 상권 다시 그리기
  useEffect(() => {
    const Lf = L.current,
      m = map.current;
    if (!mapOk || !Lf || !m) return;
    layers.current.forEach((l) => m.removeLayer(l));
    layers.current = [];
    const add = (l: Leaflet) => {
      l.addTo(m);
      layers.current.push(l);
      return l;
    };
    const marker = (lat: number, lng: number, html: string, onclick?: () => void) => {
      const l = add(Lf.marker([lat, lng], { icon: Lf.divIcon({ html, className: '', iconSize: null }) }));
      if (onclick) l.on('click', onclick);
    };
    stores.forEach((s) => {
      if (s.lat == null || s.lng == null) return;
      marker(
        s.lat,
        s.lng,
        `<span class="pin logo ${s.status === 'CLOSED' ? 'k' : ''}" style="cursor:pointer"><img src="/pin.png" alt="">${esc(s.name)}${s.type === 'DIRECT' ? '<em>직영</em>' : ''}</span>`,
        () => storeFocus(s),
      );
      if (s.status !== 'CLOSED' && rings) add(Lf.circle([s.lat, s.lng], { radius, color: '#e5432f', weight: 1, dashArray: '4 4', fillOpacity: 0.03 }));
    });
    if (drawing) {
      const P = drawPts();
      if (P.length)
        add(
          P.length > 2
            ? Lf.polygon(P, { color: '#ff4b2b', weight: 2, fillOpacity: 0.16, dashArray: '5 5' })
            : Lf.polyline(P, { color: '#ff4b2b', weight: 2, dashArray: '5 5' }),
        );
      (tool === 'circle' ? (cc ? [cc] : []) : tool === 'free' ? [] : pts).forEach((p) => marker(p[0], p[1], '<span class="vtx"></span>'));
    }
    // 저장한 상권 (숨긴 것은 빼고). 누르면 고치기
    areas.forEach((a) => {
      if (a.hidden || a.shape.pts.length < 3) return;
      const c = areaColor(a);
      const pg = add(Lf.polygon(a.shape.pts, { color: c, weight: 2, fillOpacity: 0.12 }));
      pg.bindTooltip(`${esc(a.name)} · ${ST_KO[a.status]}`, { sticky: true });
      pg.on('click', () => !st.current.drawing && setEditing(a));
      if (labels && a.center)
        marker(a.center[0], a.center[1], `<span class="pin" style="background:${c};color:#fff;border-color:${c}">${esc(a.name)}</span>`, () => !st.current.drawing && setEditing(a));
    });
    // 주소 검색으로 찾은 곳 + 고른 반경
    if (found) {
      add(Lf.circle([found.lat, found.lng], { radius, color: '#2f6bed', weight: 1.5, dashArray: '4 4', fillOpacity: 0.05 }));
      marker(found.lat, found.lng, `<span class="pin" style="background:#2f6bed;color:#fff;border-color:#2f6bed">📍 ${esc(found.name || found.address)}</span>`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOk, stores, areas, radius, rings, labels, drawing, tool, pts, cc, cr, drawPts, found]);

  // 주소 · 장소 검색 → 하나면 바로 이동, 여럿이면 고르게
  const goHit = (h: GeoHit) => {
    setFound(h);
    setHits(null);
    focus.current = { id: null, prev: null };
    map.current?.flyTo([h.lat, h.lng], 16, { duration: 0.6 });
  };
  const locate = async (from: 'q' | 'aq', text: string) => {
    const t = text.trim();
    if (!t) return toast(from === 'q' ? '매장 이름이나 주소를 넣어 주세요' : '주소를 넣어 주세요');
    if (busy) return;
    setBusy(true);
    try {
      const list = await api<GeoHit[]>(`geo/search?q=${encodeURIComponent(t)}`);
      if (!list.length) return toast('찾는 곳이 없어요. 주소를 조금 더 자세히 넣어 주세요');
      if (list.length === 1) goHit(list[0]);
      else setHits({ from, list });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 매장 이름 · 주소 → 오픈업 건물 추정 월매출. 찾은 곳은 지도에 핀으로
  const obLookup = async (text: string) => {
    const t = text.trim();
    if (!t) return toast('매장 이름이나 주소를 넣어 주세요');
    if (ob.busy) return;
    const run = ++obRun.current;
    const set = (v: Partial<typeof ob>) => run === obRun.current && setOb((o) => ({ ...o, ...v }));
    setOb({ busy: true, res: null, err: '', stage: '위치를 찾는 중…' });
    try {
      // 1) 위치를 찾고 맥미니(오픈업 로그인 브라우저)에 조회를 맡긴다 2) 끝날 때까지 몇 초마다 묻는다
      const job = await api<{ jobId: string; place: string; lat: number; lng: number }>(`geo/openub?q=${encodeURIComponent(t)}`);
      setFound({ name: t, address: job.place, lat: job.lat, lng: job.lng, kind: 'place' });
      focus.current = { id: null, prev: null };
      map.current?.flyTo([job.lat, job.lng], 17, { duration: 0.6 });
      const until = Date.now() + 3 * 60_000;
      while (run === obRun.current) {
        const st = await api<{ status: string; error: string | null; result: (ObResult & { none?: string }) | null }>(`geo/openub/jobs/${job.jobId}`);
        if (st.status === 'DONE') {
          if (!st.result || st.result.none) set({ busy: false, err: st.result?.none ?? '결과가 비어 있어요' });
          else set({ busy: false, res: st.result });
          loadHist();
          return;
        }
        if (st.status === 'FAILED' || st.status === 'CANCELED') {
          loadHist();
          return set({ busy: false, err: st.error || '맥미니가 오픈업 조회에 실패했어요' });
        }
        if (Date.now() > until) return set({ busy: false, err: '3분 안에 맥미니가 답하지 않았어요. 맥미니가 켜져 있는지 확인해 주세요' });
        set({ stage: st.status === 'QUEUED' ? '맥미니에 맡겼어요 · 차례를 기다리는 중… (최대 30초)' : '맥미니가 오픈업에서 찾는 중…' });
        await new Promise((r) => setTimeout(r, 2500));
      }
    } catch (e) {
      set({ busy: false, err: (e as Error).message });
    }
  };
  // 지난 조회 결과를 다시 연다 (맥미니에 다시 묻지 않는다)
  const obOpen = async (h: ObHist) => {
    if (ob.busy) return;
    ++obRun.current;
    try {
      const st = await api<{ status: string; error: string | null; result: (ObResult & { none?: string }) | null }>(`geo/openub/jobs/${h.id}`);
      if (st.status !== 'DONE' || !st.result || st.result.none)
        return setOb({ busy: false, res: null, err: st.error || st.result?.none || '이 조회는 결과가 없어요', stage: '' });
      const r = st.result;
      setQ(h.q);
      setOb({ busy: false, res: r, err: '', stage: '' });
      setFound({ name: h.q, address: r.place, lat: r.lat, lng: r.lng, kind: 'place' });
      focus.current = { id: null, prev: null };
      map.current?.flyTo([r.lat, r.lng], 17, { duration: 0.6 });
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const hitList = (from: 'q' | 'aq') =>
    hits?.from === from && (
      <div className="col" style={{ gap: 2, marginTop: 8 }}>
        <div className="xs mut">{hits.list.length}곳이 나왔어요 · 골라 주세요</div>
        {hits.list.map((h, i) => (
          <button key={i} className="btn sm ghost" style={{ justifyContent: 'flex-start', textAlign: 'left' }} onClick={() => goHit(h)}>
            {h.name ? <b>{h.name}</b> : null} <span className="xs mut">{h.address}</span>
          </button>
        ))}
      </div>
    );

  // 관리 탭에서 고른 상권을 화면에 맞춰 보여 준다
  useEffect(() => {
    const a = areas.find((x) => x.id === showId);
    if (!mapOk || !a || !map.current) return;
    map.current.fitBounds(a.shape.pts, { padding: [30, 30], maxZoom: 17 });
  }, [mapOk, showId, areas]);

  const flyArea = (a: Area) => map.current?.fitBounds(a.shape.pts, { padding: [30, 30], maxZoom: 17 });

  // 자유 그리기: 지도 위에 투명한 판을 깔고 끈 선을 상권 경계로 바꾼다
  useEffect(() => {
    const el = mapEl.current;
    if (!el || !drawing || tool !== 'free' || !mapOk) return;
    const ov = document.createElement('div');
    ov.id = 'freeov';
    ov.innerHTML =
      '<svg width="100%" height="100%"><polyline fill="rgba(255,75,43,.12)" stroke="#ff4b2b" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points=""/></svg>';
    el.appendChild(ov);
    const pl = ov.querySelector('polyline')!;
    let P: [number, number][] | null = null;
    const pos = (e: PointerEvent): [number, number] => {
      const r = ov.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const draw = () => pl.setAttribute('points', (P || []).map((p) => p.join(',')).join(' '));
    ov.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try {
        ov.setPointerCapture(e.pointerId);
      } catch {}
      P = [pos(e)];
      draw();
    });
    ov.addEventListener('pointermove', (e) => {
      if (!P) return;
      const p = pos(e),
        last = P[P.length - 1];
      if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) < 3) return;
      P.push(p);
      draw();
    });
    const end = () => {
      if (!P) return;
      const raw = P;
      P = null;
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
    ov.style.cursor = freePan ? '' : 'crosshair';
    return () => ov.remove();
  }, [drawing, tool, freePan, mapOk]);

  const storeFocus = (s: AreaStore) => {
    const m = map.current;
    if (st.current.drawing || !m || s.lat == null || s.lng == null) return;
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
    m.flyTo([s.lat, s.lng], 15, { duration: 0.6 });
    toast(`${s.name}${s.address ? ` · ${s.address.replace(/^(경기|충북|서울)\s*/, '')}` : ''} · 한 번 더 누르면 원래 화면`, 3500);
  };

  // 반경 버튼: 고른 반경 원이 화면에 꼭 맞게 확대 (확대한 매장, 없으면 화면 가운데에서 가장 가까운 매장 기준)
  const radiusPick = (r: number) => {
    setRadius(r);
    try {
      localStorage.setItem('kk.arR', String(r));
    } catch {}
    setTimeout(() => {
      const m = map.current,
        el = mapEl.current;
      if (!m || !el) return;
      const ctr = m.getCenter();
      const v = { lat: ctr.lat as number, lng: ctr.lng as number, z: m.getZoom() as number };
      let c: LL | null = null;
      const fs = stores.find((s) => s.id === focus.current.id);
      if (fs?.lat != null && fs.lng != null) c = [fs.lat, fs.lng];
      else {
        const S = stores.filter((s) => s.status !== 'CLOSED' && s.lat != null && s.lng != null);
        const d = (s: AreaStore) => (s.lat! - v.lat) ** 2 + ((s.lng! - v.lng) * Math.cos((v.lat * Math.PI) / 180)) ** 2;
        const n = S.sort((a, b) => d(a) - d(b))[0];
        if (n) {
          c = [n.lat!, n.lng!];
          if (!focus.current.id) focus.current.prev = v;
          focus.current.id = n.id;
        }
      }
      if (!c) c = [v.lat, v.lng];
      const dim = Math.max(200, Math.min(el.clientWidth, el.clientHeight));
      const mpp = (2 * r) / (0.6 * dim);
      const z = Math.max(7, Math.min(19, Math.floor(Math.log2((156543.03 * Math.cos((c[0] * Math.PI) / 180)) / mpp))));
      m.flyTo(c, z, { duration: 0.6 });
    }, 60);
  };

  const startDraw = useCallback((t: Tool) => {
    setDrawing(true);
    setFreePan(false);
    setToolS(t);
    setPts([]);
    setCc(null);
    toast(
      t === 'circle'
        ? '지도에서 원의 중심을 누르세요'
        : t === 'rect'
          ? '두 모서리를 차례로 누르세요'
          : t === 'free'
            ? '마우스를 누른 채 경계를 따라 그리세요'
            : '지도를 눌러 꼭짓점을 찍으세요',
    );
  }, []);
  useEffect(() => {
    if (drawReq) startDraw('poly');
  }, [drawReq, startDraw]);
  const stopDraw = () => {
    setDrawing(false);
    setPts([]);
    setCc(null);
  };
  const setTool = (t: Tool) => {
    setToolS(t);
    setPts([]);
    setCc(null);
  };

  const P = drawPts();
  const hud =
    P.length >= 3 ? (
      <>
        <b>{areaFmt(polyArea(P))}</b> · 둘레 {(perim(P) / 1000).toFixed(2)}km
      </>
    ) : tool === 'circle' ? (
      '지도에서 원의 중심을 누르세요'
    ) : tool === 'rect' ? (
      '지도에서 사각형의 두 모서리를 차례로 누르세요'
    ) : tool === 'free' ? (
      '지도 위에서 마우스를 누른 채 상권 경계를 따라 한 바퀴 그리세요'
    ) : (
      `지도를 눌러 꼭짓점을 찍으세요 (${pts.length}점)`
    );

  const drawCard = drawing ? (
    <div className="card dr-on">
      <h3>
        상권 그리기 <span className="tag acc r">그리는 중</span>
      </h3>
      <div className="seg" style={{ marginBottom: 10 }}>
        {TOOLS.map(([k, n]) => (
          <button key={k} className={tool === k ? 'on' : ''} onClick={() => setTool(k)}>
            {n}
          </button>
        ))}
      </div>
      {tool === 'circle' && (
        <>
          <label className="xs mut">반경</label>
          <ChipBar label="반경" style={{ margin: '4px 0 6px' }} items={[50, 100, 300, 500, 1000, 1500, 2000, 3000].map((r) => [r, rLabel(r)] as const)} value={cr} onChange={setCr} />
          <input type="range" min={50} max={5000} step={50} value={cr} onChange={(e) => setCr(Number(e.target.value))} />
          <span className="xs b">{cr >= 1000 ? `${(cr / 1000).toFixed(2)}km` : `${cr}m`}</span>
        </>
      )}
      {tool === 'free' && (
        <div className="row" style={{ gap: 6, margin: '0 0 6px' }}>
          <button className={`btn sm ${freePan ? '' : 'pri'}`} onClick={() => setFreePan(false)}>
            ✏️ 그리기
          </button>
          <button className={`btn sm ${freePan ? 'pri' : ''}`} onClick={() => setFreePan(true)}>
            ✋ 지도 이동 · 확대
          </button>
          <span className="xs mut">위치를 맞춘 뒤 그리기로 돌아오세요</span>
        </div>
      )}
      <div className="dr-hud" id="drawhud">
        {hud}
      </div>
      <div className="row" style={{ marginTop: 10, gap: 6 }}>
        {tool === 'poly' && (
          <button className="btn sm" onClick={() => setPts((p) => p.slice(0, -1))}>
            한 점 취소
          </button>
        )}
        <button
          className="btn sm ghost"
          onClick={() => {
            setPts([]);
            setCc(null);
          }}
        >
          다시
        </button>
        <button className="btn sm ghost" onClick={stopDraw}>
          그만
        </button>
        <span className="grow" />
        <button className="btn sm pri" id="drawsave" disabled={!drawReady} onClick={() => drawReady && setPending({ type: tool, pts: P, ...(tool === 'circle' && cc ? { c: cc, r: cr } : {}) })}>
          완료 · 저장
        </button>
      </div>
    </div>
  ) : (
    <div className="card">
      <h3>상권 그리기</h3>
      <div className="sm mut">지도에 상권 경계를 그려 저장하고, 기존 매장 영업지역과 겹치는지 자동으로 확인해요.</div>
      <div className="dr-tools">
        {TOOLS.map(([k, n, d]) => (
          <button key={k} onClick={() => startDraw(k)}>
            <b>{n}</b>
            <span>{d}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="grid" style={{ gridTemplateColumns: '340px 1fr', alignItems: 'start' }} id="areawrap">
      <div className="col">
        <div className="card">
          <h3>
            매장 · 주소로 매출 바로 조회{' '}
            <span className="r">
              <OpenubLogin />
            </span>
          </h3>
          <div className="row">
            <input
              id="obq"
              placeholder="예: 송쭈집 마곡나루점 / 강서구 공항대로 206"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && obLookup(q)}
            />
            <button className="btn pri" disabled={ob.busy} onClick={() => obLookup(q)}>
              조회
            </button>
          </div>
          {ob.busy ? (
            <div className="empty load">{ob.stage}</div>
          ) : ob.err ? (
            <div className="col" style={{ gap: 8, marginTop: 8 }}>
              <div className="red sm">
                {openubExpired(ob.err) && !operator ? '오픈업 연결이 잠시 끊겼어요. 운영사에서 다시 연결하면 조회할 수 있어요.' : ob.err}
              </div>
              {openubExpired(ob.err) && <OpenubLogin label="오픈업 다시 로그인 (휴대폰 인증번호)" className="btn sm pri" />}
            </div>
          ) : ob.res ? (
            <OpenubResult
              r={ob.res}
              onAlt={(a) => {
                setQ(a);
                void obLookup(a);
              }}
            />
          ) : null}
        </div>
        <ObHistory list={obHist} onOpen={(h) => void obOpen(h)} />
        <div className="card">
          <h3>주소 검색</h3>
          <div className="row">
            <input
              id="aq"
              placeholder="예: 경기 안성시 공도읍 진사길 15-9"
              value={aq}
              onChange={(e) => setAq(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && locate('aq', aq)}
            />
            <button className="btn pri" disabled={busy} onClick={() => locate('aq', aq)}>
              검색
            </button>
          </div>
          {hitList('aq')}
          {found && (
            <div className="row xs" style={{ gap: 6, marginTop: 8 }}>
              <span className="grow mut">📍 {found.address}</span>
              <button className="btn sm ghost" onClick={() => setFound(null)}>
                핀 지우기
              </button>
            </div>
          )}
        </div>
        {drawCard}
        <div className="card">
          <h3>
            저장한 상권{' '}
            <span className="r">
              <button className="btn sm ghost" onClick={onManage}>
                관리 ›
              </button>
            </span>
          </h3>
          {areas.length ? (
            <div className="col" style={{ gap: 4 }}>
              {areas.slice(0, 8).map((a) => (
                <div key={a.id} className="row sm" style={{ gap: 6, cursor: 'pointer', opacity: a.hidden ? 0.5 : 1 }} onClick={() => flyArea(a)}>
                  <i style={{ width: 10, height: 10, borderRadius: 3, background: areaColor(a), flex: 'none' }} />
                  <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {a.name}
                  </span>
                  <span className="tag">{ST_KO[a.status]}</span>
                </div>
              ))}
              {areas.length > 8 && <div className="xs mut">외 {areas.length - 8}개 · 관리에서 모두 보기</div>}
            </div>
          ) : (
            <div className="empty">아직 없음</div>
          )}
        </div>
      </div>
      <div className="col">
        <div className="card" style={{ padding: 10 }}>
          <div className="row wrap" style={{ marginBottom: 8, gap: 8 }}>
            <div className="row wrap sm" style={{ gap: 10 }}>
              <span className="lg">
                <i style={{ background: '#e5432f' }} />
                운영 매장
              </span>
              <span className="lg">
                <i style={{ background: '#9ca3af' }} />
                폐업
              </span>
              <span className="lg">
                <i style={{ background: '#5aa9ff' }} />
                영업지역
              </span>
              <span className="lg">
                <i style={{ background: '#3ecf8e' }} />
                확정
              </span>
              <span className="lg">
                <i style={{ background: '#ff9a3c' }} />
                후보
              </span>
              <span className="lg">
                <i style={{ background: '#a855f7' }} />
                관심
              </span>
              <span className="tag" id="mapkind">
                기본 지도
              </span>
            </div>
            <span className="grow" />
            <label className="xs mut">
              <input type="checkbox" style={{ width: 'auto' }} checked={labels} onChange={(e) => setLabels(e.target.checked)} /> 이름
            </label>
            <label className="xs mut">
              <input type="checkbox" style={{ width: 'auto' }} checked={rings} onChange={(e) => setRings(e.target.checked)} /> 매장 반경
            </label>
            <ChipBar label="매장 반경" items={RADII.map((r) => [r, rLabel(r)] as const)} value={radius} onChange={radiusPick} />
          </div>
          <div style={{ position: 'relative' }}>
            <div id="map" ref={mapEl} className={`map${drawing ? ' drawing' : ''}`} />
            {/* 지도를 띄우기 전에는 지도 자리에 뼈대 */}
            {!mapOk && <Sk h="100%" r={12} style={{ position: 'absolute', inset: 0 }} />}
          </div>
          {prov === 'osm' && (
            <div className="xs mut" style={{ marginTop: 6 }}>
              기본 지도(OpenStreetMap) 사용 중 · 네이버 지도 Client ID(NEXT_PUBLIC_NAVER_MAP_CLIENT_ID)가 없거나 인증에 실패했어요
            </div>
          )}
        </div>
      </div>
      {pending && (
        <AreaEdit
          shape={pending}
          stores={stores}
          nextNo={areas.length + 1}
          onClose={() => setPending(null)}
          onSaved={(a) => {
            onUpsert(a);
            setPending(null);
            stopDraw();
          }}
        />
      )}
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
    </div>
  );
}

/** 서버 geo/openub/history 한 줄 */
interface ObHist {
  id: string;
  q: string;
  place: string;
  by: string | null;
  at: string;
  status: string;
  ok: boolean;
  monthSales: number | null;
  error: string | null;
}

const histAt = (s: string) => {
  const d = new Date(s);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** 오픈업 조회 기록: 누르면 그때 결과를 다시 연다 */
function ObHistory({ list, onOpen }: { list: ObHist[] | null; onOpen: (h: ObHist) => void }) {
  const [all, setAll] = useState(false);
  if (list === null) return <SkList rows={3} avatar={false} />;
  if (!list.length) return null;
  const L = all ? list : list.slice(0, 5);
  return (
    <div className="card">
      <h3>
        최근 조회 <span className="r xs mut">1년 보관</span>
      </h3>
      <div className="col" style={{ gap: 2 }}>
        {L.map((h) => (
          <button
            key={h.id}
            className="btn sm ghost"
            style={{ justifyContent: 'flex-start', textAlign: 'left', display: 'block', width: '100%' }}
            disabled={!h.ok}
            title={h.ok ? '그때 결과 다시 보기' : (h.error ?? '진행 중')}
            onClick={() => onOpen(h)}
          >
            <div className="row" style={{ gap: 6 }}>
              <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.q}</b>
              <span className={'r xs ' + (h.ok ? '' : 'mut')}>
                {h.ok ? obWon(h.monthSales) : h.status === 'FAILED' || h.status === 'CANCELED' || h.status === 'DONE' ? '결과 없음' : '조회 중'}
              </span>
            </div>
            <div className="xs mut" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {histAt(h.at)}
              {h.by ? ` · ${h.by}` : ''}
              {h.place ? ` · ${h.place}` : ''}
            </div>
          </button>
        ))}
      </div>
      {list.length > 5 && (
        <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setAll(!all)}>
          {all ? '접기' : `${list.length - 5}건 더 보기`}
        </button>
      )}
    </div>
  );
}
