'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import {
  AREA_COL,
  AREA_ST,
  RADII,
  areaFmt,
  circlePts,
  loadLeaflet,
  perim,
  polyArea,
  rLabel,
  rectPts,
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
const ready = () => toast('준비 중이에요');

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
export function AreaMap({ stores, drawReq, onManage }: { stores: AreaStore[]; drawReq: number; onManage: () => void }) {
  const [radius, setRadius] = useState(500);
  const [labels, setLabels] = useState(true);
  const [rings, setRings] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [tool, setToolS] = useState<Tool>('poly');
  const [pts, setPts] = useState<LL[]>([]);
  const [cc, setCc] = useState<LL | null>(null);
  const [cr, setCr] = useState(500);
  const [freePan, setFreePan] = useState(false);
  const [pending, setPending] = useState<LL[] | null>(null);
  const [q, setQ] = useState('');
  // 가맹 개설의 '상권 매출 보기'는 /area?q=주소 로 온다. 검색칸을 채워 둔다
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('q');
    if (v) setQ(v);
  }, []);
  const [aq, setAq] = useState('');
  const [mapOk, setMapOk] = useState(false);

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

  // 지도 만들기 (OpenStreetMap 기본 지도)
  useEffect(() => {
    let dead = false;
    loadLeaflet()
      .then((Lf) => {
        if (dead || !mapEl.current) return;
        L.current = Lf;
        const c0: LL = st.current.stores.some((s) => s.lat) ? [37.1, 127.2] : [37.2, 127.1];
        const m = Lf.map(mapEl.current, { zoomControl: true }).setView(c0, 9);
        Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
        m.on('click', (e: { latlng: { lat: number; lng: number } }) => clickRef.current(e.latlng.lat, e.latlng.lng));
        map.current = m;
        setMapOk(true);
      })
      .catch((e: Error) => toast(e.message));
    return () => {
      dead = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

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
    // labels: 저장한 상권 이름표 (상권이 생기면 함께 그린다)
    void labels;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOk, stores, radius, rings, labels, drawing, tool, pts, cc, cr, drawPts]);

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
          <div className="seg" style={{ margin: '4px 0 6px', flexWrap: 'wrap' }}>
            {[50, 100, 300, 500, 1000, 1500, 2000, 3000].map((r) => (
              <button key={r} className={cr === r ? 'on' : ''} onClick={() => setCr(r)}>
                {rLabel(r)}
              </button>
            ))}
          </div>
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
        <button className="btn sm pri" id="drawsave" disabled={!drawReady} onClick={() => drawReady && setPending(P)}>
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
            매장 · 주소로 매출 바로 조회 <span className="r xs mut">오픈업</span>
          </h3>
          <div className="row">
            <input
              id="obq"
              placeholder="예: 송쭈집 마곡나루점 / 강서구 공항대로 206"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && (q.trim() ? ready() : toast('매장 이름이나 주소를 넣어 주세요'))}
            />
            <button className="btn pri" onClick={() => (q.trim() ? ready() : toast('매장 이름이나 주소를 넣어 주세요'))}>
              조회
            </button>
          </div>
        </div>
        <div className="card">
          <h3>주소 검색</h3>
          <div className="row">
            <input
              id="aq"
              placeholder="예: 경기 안성시 공도읍 진사길 15-9"
              value={aq}
              onChange={(e) => setAq(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && aq.trim() && ready()}
            />
            <button className="btn pri" onClick={() => aq.trim() && ready()}>
              검색
            </button>
          </div>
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
          <div className="empty">아직 없음</div>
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
            <div className="seg">
              {RADII.map((r) => (
                <button key={r} className={radius === r ? 'on' : ''} onClick={() => radiusPick(r)}>
                  {rLabel(r)}
                </button>
              ))}
            </div>
          </div>
          <div id="map" ref={mapEl} className={`map${drawing ? ' drawing' : ''}`} />
          <div className="xs mut" style={{ marginTop: 6 }}>
            기본 지도(OpenStreetMap) 사용 중 · 연동 › 네이버 지도에 Client ID를 넣으면 네이버 지도로 바뀌어요
          </div>
        </div>
      </div>
      {pending && <AreaSave pts={pending} onClose={() => setPending(null)} stores={stores} />}
    </div>
  );
}

/** 상권 저장 (기존 본사앱 areaEdit 새 상권). 상권 API 가 생기면 실제로 저장한다 */
function AreaSave({ pts, stores, onClose }: { pts: LL[]; stores: AreaStore[]; onClose: () => void }) {
  const [name, setName] = useState('새 상권 1');
  const [status, setStatus] = useState<string>('후보');
  const [owner, setOwner] = useState('');
  const [col, setCol] = useState(AREA_COL[0]);
  const [tags, setTags] = useState('');
  const [memo, setMemo] = useState('');
  return (
    <Modal onClose={onClose}>
      <h2>상권 저장</h2>
      <div className="xs mut" style={{ margin: '-8px 0 14px' }}>
        {areaFmt(polyArea(pts))}
      </div>
      <div className="fg">
        <div>
          <label>상권 이름</label>
          <input id="ae_n" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="fg fg2">
          <div>
            <label>상태</label>
            <select id="ae_s" value={status} onChange={(e) => setStatus(e.target.value)}>
              {AREA_ST.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label>영업지역으로 지정할 매장</label>
            <select id="ae_o" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">없음</option>
              {stores
                .filter((s) => s.status !== 'CLOSED')
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
          </div>
        </div>
        <div>
          <label>색상</label>
          <div className="row" id="ae_c" style={{ gap: 8 }}>
            {AREA_COL.map((c) => (
              <button key={c} type="button" className={`swatch ${c === col ? 'on' : ''}`} style={{ background: c }} onClick={() => setCol(c)} />
            ))}
          </div>
        </div>
        <div>
          <label>
            태그 <span className="xs mut">(쉼표로 구분)</span>
          </label>
          <input id="ae_t" value={tags} placeholder="예: 대학가, 신도시, 경쟁점 많음" onChange={(e) => setTags(e.target.value)} />
        </div>
        <div>
          <label>메모</label>
          <textarea id="ae_m" rows={3} placeholder="유동인구, 경쟁점, 임대료, 상권 특징 등" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn ghost" onClick={onClose}>
          취소
        </button>
        <span className="grow" />
        <button className="btn pri" onClick={ready}>
          상권 저장
        </button>
      </div>
    </Modal>
  );
}
