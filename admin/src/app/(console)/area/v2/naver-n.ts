// 상권 지도 2차(map-n.tsx)용 네이버 지도(NCP Maps JS v3) — Leaflet 모양 그대로 감싼다.
// 옛 화면용 area-naver.ts 와 같은 방법인데, 2차 지도가 더 쓰는 것(레이어 묶음 · 겹 순서(pane) · 확대 단추 · 전체 보기 칸 ·
// 말풍선 · zoomend · project/unproject · setStyle · bringToFront)까지 맞춘다.
// NEXT_PUBLIC_NAVER_MAP_CLIENT_ID 가 없거나 인증에 실패하면 map-n.tsx 가 OpenStreetMap(Leaflet)으로 돌아간다.
import type { LL, Leaflet } from '../area-geo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type W = Window & { naver?: N; navermap_authFailure?: () => void };
type Ev = { latlng: { lat: number; lng: number } };

let naverP: Promise<N> | null = null;
let authFail: (() => void) | null = null;

/** maps.js 를 한 번만 붙인다. 키가 틀리거나 주소가 등록되지 않았으면 onAuthFail 이 불린다 */
function loadNaver(keyId: string): Promise<N> {
  const w = window as W;
  w.navermap_authFailure = () => authFail?.();
  if (w.naver?.maps?.Map) return Promise.resolve(w.naver.maps);
  if (!naverP)
    naverP = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = `https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(keyId)}`;
      s.onload = () => (w.naver?.maps?.Map ? res(w.naver.maps) : rej(new Error('네이버 지도를 불러오지 못했어요')));
      s.onerror = () => {
        naverP = null;
        rej(new Error('네이버 지도를 불러오지 못했어요'));
      };
      document.head.appendChild(s);
    });
  return naverP;
}

/* Leaflet 과 같은 Web Mercator 화면 좌표 (256 × 2^z) */
const TILE = 256;
type Pt = { x: number; y: number; subtract: (d: [number, number]) => Pt };
const pt = (x: number, y: number): Pt => ({ x, y, subtract: ([dx, dy]) => pt(x - dx, y - dy) });
function project(p: LL, z: number): Pt {
  const s = TILE * 2 ** z;
  const sin = Math.sin((Math.max(-85.0511, Math.min(85.0511, p[0])) * Math.PI) / 180);
  return pt(((p[1] + 180) / 360) * s, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s);
}
function unproject(q: Pt, z: number): LL {
  const s = TILE * 2 ** z;
  const lng = (q.x / s) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * q.y) / s))) * 180) / Math.PI;
  return [lat, lng];
}

const DASH = (d?: string) => (d ? (Number(d.split(' ')[0]) <= 4 ? 'shortdash' : 'dash') : 'solid');
const stop = (d: HTMLElement) =>
  ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'wheel'].forEach((e) => d.addEventListener(e, (x) => x.stopPropagation()));

/** Leaflet 대신 쓰는 네이버 지도 묶음. onAuthFail: 키 인증 실패(등록 안 된 주소 등) */
export async function loadNaverN(keyId: string, onAuthFail: () => void): Promise<Leaflet> {
  const nm = await loadNaver(keyId);
  authFail = onAuthFail;
  const ll = (p: LL) => new nm.LatLng(p[0], p[1]);
  const plain = (c: N) => ({ lat: c.lat() as number, lng: c.lng() as number });
  let front = 1000;

  type Opt = {
    pane?: string;
    color?: string;
    weight?: number;
    opacity?: number;
    fillColor?: string;
    fillOpacity?: number;
    dashArray?: string;
    interactive?: boolean;
  };
  type Tip = { html: string; sticky?: boolean; offset?: [number, number]; className?: string };
  type Owner = { raw: N; fire: (ev: string, c: N) => void; zOf: (pane?: string) => number };

  /** 겹(마커 · 도형) 하나. Leaflet 의 addTo · on · bindTooltip · setStyle · bringToFront · remove */
  function layer(make: (o: Owner) => N, opts: { vector: boolean; at?: LL; style?: (o: Opt) => N }) {
    let obj: N = null;
    let owner: Owner | null = null;
    const subs: Record<string, (() => void)[]> = {};
    let tip: Tip | null = null;
    let tipM: N = null;
    const hideTip = () => {
      tipM?.setMap(null);
      tipM = null;
    };
    const showTip = (at: N) => {
      if (!tip || !owner) return;
      if (tipM) return tipM.setPosition(at);
      const [ox, oy] = tip.offset ?? [0, 0];
      tipM = new nm.Marker({
        map: owner.raw,
        position: at,
        clickable: false,
        zIndex: 5000,
        icon: {
          content: `<div class="leaflet-tooltip leaflet-tooltip-top ${tip.className ?? ''}" style="position:absolute;left:0;top:0;white-space:nowrap;pointer-events:none;transform:translate(calc(-50% + ${ox}px),calc(-100% + ${oy}px))">${tip.html}</div>`,
          anchor: new nm.Point(0, 0),
        },
      });
    };
    function wire() {
      nm.Event.addListener(obj, 'click', (e: N) => {
        (subs.click ?? []).forEach((f) => f());
        // Leaflet 도형 클릭은 지도 클릭으로도 올라간다 (그리는 중이면 꼭짓점을 찍게)
        if (opts.vector && e?.coord) owner?.fire('click', e.coord);
      });
      nm.Event.addListener(obj, 'mouseover', (e: N) => {
        (subs.mouseover ?? []).forEach((f) => f());
        showTip(tip?.sticky && e?.coord ? e.coord : opts.at ? ll(opts.at) : e?.coord);
      });
      nm.Event.addListener(obj, 'mousemove', (e: N) => tip?.sticky && e?.coord && showTip(e.coord));
      nm.Event.addListener(obj, 'mouseout', () => {
        (subs.mouseout ?? []).forEach((f) => f());
        hideTip();
      });
    }
    const L = {
      addTo(m: Owner) {
        owner = m;
        obj = make(m);
        wire();
        return L;
      },
      on(ev: string, fn: () => void) {
        (subs[ev] = subs[ev] ?? []).push(fn);
        return L;
      },
      bindTooltip(html: string, o?: Omit<Tip, 'html'>) {
        tip = { html, ...o };
        return L;
      },
      setStyle(o: Opt) {
        if (obj && opts.style) obj.setOptions(opts.style(o));
        return L;
      },
      bringToFront() {
        obj?.setZIndex?.(++front);
        return L;
      },
      remove() {
        hideTip();
        obj?.setMap(null);
        obj = null;
      },
    };
    return L;
  }

  const shape = (o: Opt) => ({
    strokeColor: o.color ?? '#3388ff',
    strokeOpacity: o.opacity ?? 1,
    strokeWeight: o.weight ?? 3,
    strokeStyle: DASH(o.dashArray),
  });
  const area = (o: Opt) => ({ ...shape(o), fillColor: o.fillColor ?? o.color ?? '#3388ff', fillOpacity: o.fillOpacity ?? 0.2 });

  /** 지도 모서리 칸 (Leaflet 처럼 아래쪽은 나중에 붙인 것이 위로) */
  function corner(el: HTMLElement, pos: string) {
    const [v, h] = pos === 'bottomright' ? ['bottom', 'right'] : pos === 'bottomleft' ? ['bottom', 'left'] : pos === 'topleft' ? ['top', 'left'] : ['top', 'right'];
    let c = el.querySelector<HTMLElement>(`:scope > .leaflet-${v}.leaflet-${h}`);
    if (!c) {
      c = document.createElement('div');
      c.className = `leaflet-${v} leaflet-${h}`;
      c.style.cssText = `position:absolute;${v}:0;${h}:0;z-index:1000;display:flex;flex-direction:column;align-items:${h === 'right' ? 'flex-end' : 'flex-start'};pointer-events:none`;
      el.appendChild(c);
    }
    return { c, bottom: v === 'bottom' };
  }
  function place(m: { el: HTMLElement }, pos: string, d: HTMLElement) {
    d.classList.add('leaflet-control');
    d.style.pointerEvents = 'auto';
    const { c, bottom } = corner(m.el, pos);
    if (bottom) c.insertBefore(d, c.firstChild);
    else c.appendChild(d);
  }

  return {
    naver: true,
    divIcon: (o: { html: string; className?: string }) => o,
    tileLayer: () => ({ addTo: () => null }),
    DomUtil: {
      create(tag: string, cls: string) {
        const d = document.createElement(tag);
        d.className = cls;
        return d;
      },
    },
    DomEvent: { disableClickPropagation: stop },
    Control: {
      extend(def: { onAdd: (m: N) => HTMLElement }) {
        return class {
          private d: HTMLElement | null = null;
          constructor(private o: { position?: string }) {}
          addTo(m: { el: HTMLElement }) {
            this.d = def.onAdd(m);
            place(m, this.o.position ?? 'topright', this.d);
            return this;
          }
          getContainer() {
            return this.d;
          }
        };
      },
    },
    control: {
      zoom(o: { position?: string; zoomInTitle?: string; zoomOutTitle?: string }) {
        return {
          addTo(m: { el: HTMLElement; raw: N }) {
            const d = document.createElement('div');
            d.className = 'leaflet-control-zoom leaflet-bar';
            d.style.cssText = 'background:#fff;display:flex;flex-direction:column';
            const btn = (t: string, title: string, dz: number) => {
              const a = document.createElement('a');
              a.href = '#';
              a.role = 'button';
              a.title = title;
              a.setAttribute('aria-label', title);
              a.textContent = t;
              a.style.cssText = 'display:block;text-align:center;text-decoration:none;cursor:pointer';
              a.addEventListener('click', (e) => {
                e.preventDefault();
                m.raw.setZoom(m.raw.getZoom() + dz, true);
              });
              d.appendChild(a);
            };
            btn('+', o.zoomInTitle ?? '확대', 1);
            btn('−', o.zoomOutTitle ?? '축소', -1);
            stop(d);
            place(m, o.position ?? 'topleft', d);
            return this;
          },
        };
      },
    },
    layerGroup() {
      let map: Owner | null = null;
      let list: { addTo: (m: Owner) => unknown; remove: () => void }[] = [];
      const G = {
        addTo(m: Owner) {
          map = m;
          list.forEach((l) => l.addTo(m));
          return G;
        },
        addLayer(l: { addTo: (m: Owner) => unknown; remove: () => void }) {
          list.push(l);
          if (map) l.addTo(map);
          return G;
        },
        clearLayers() {
          list.forEach((l) => l.remove());
          list = [];
          return G;
        },
      };
      return G;
    },
    marker: (p: LL, o: { icon: { html: string; className?: string }; zIndexOffset?: number; interactive?: boolean }) =>
      layer(
        (m) =>
          new nm.Marker({
            map: m.raw,
            position: ll(p),
            clickable: o.interactive !== false,
            zIndex: 2000 + (o.zIndexOffset ?? 0),
            icon: { content: `<div class="${o.icon.className ?? ''}">${o.icon.html}</div>`, anchor: new nm.Point(0, 0) },
          }),
        { vector: false, at: p },
      ),
    circle: (p: LL, o: Opt & { radius: number }) =>
      layer((m) => new nm.Circle({ map: m.raw, center: ll(p), radius: o.radius, ...area(o), clickable: o.interactive !== false, zIndex: m.zOf(o.pane) }), {
        vector: true,
        at: p,
        style: area,
      }),
    polygon: (P: LL[], o: Opt) =>
      layer((m) => new nm.Polygon({ map: m.raw, paths: [P.map(ll)], ...area(o), clickable: o.interactive !== false, zIndex: m.zOf(o.pane) }), {
        vector: true,
        style: area,
      }),
    polyline: (P: LL[], o: Opt) =>
      layer((m) => new nm.Polyline({ map: m.raw, path: P.map(ll), ...shape(o), clickable: o.interactive !== false, zIndex: m.zOf(o.pane) }), {
        vector: true,
        style: shape,
      }),
    map(el: HTMLElement) {
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.classList.add('leaflet-container');
      const raw = new nm.Map(el, {
        center: new nm.LatLng(37.2, 127.1),
        zoom: 9,
        zoomControl: false,
        mapDataControl: false,
        scaleControl: false,
        logoControlOptions: { position: nm.Position.BOTTOM_LEFT },
      });
      const subs: Record<string, ((e: Ev) => void)[]> = {};
      const panes: Record<string, number> = {};
      const emit = (ev: string, e: Ev) => (subs[ev] ?? []).forEach((f) => f(e));
      const c0 = () => plain(raw.getCenter());
      nm.Event.addListener(raw, 'click', (e: N) => M.fire('click', e.coord));
      nm.Event.addListener(raw, 'zoom_changed', () => emit('zoomend', { latlng: c0() }));
      const M = {
        raw,
        el,
        attributionControl: { setPrefix: () => M.attributionControl },
        zOf: (pane?: string) => (pane && panes[pane]) || 400,
        fire(ev: string, coord: N) {
          if (ev === 'click') emit('click', { latlng: plain(coord) });
        },
        on(ev: string, fn: (e: Ev) => void) {
          (subs[ev] = subs[ev] ?? []).push(fn);
          return M;
        },
        createPane(name: string) {
          const style = { zIndex: '' };
          // 숫자를 적으면 그 겹의 도형 zIndex 로 쓴다
          return {
            style: new Proxy(style, {
              set(t, k, v) {
                if (k === 'zIndex') panes[name] = Number(v);
                return Reflect.set(t, k, v);
              },
            }),
          };
        },
        setView(c: LL, z: number) {
          raw.setCenter(ll(c));
          raw.setZoom(z, false);
          return M;
        },
        flyTo(c: LL | { lat: number; lng: number }, z: number, o?: { duration?: number }) {
          const p: LL = Array.isArray(c) ? c : [c.lat, c.lng];
          raw.morph(ll(p), z, { duration: Math.round((o?.duration ?? 0.6) * 1000) });
        },
        fitBounds(P: LL[], o?: { padding?: [number, number]; paddingTopLeft?: [number, number]; paddingBottomRight?: [number, number]; maxZoom?: number }) {
          if (!P.length) return;
          const b = new nm.LatLngBounds(ll(P[0]), ll(P[0]));
          P.forEach((p) => b.extend(ll(p)));
          const tl = o?.paddingTopLeft ?? o?.padding ?? [0, 0];
          const br = o?.paddingBottomRight ?? o?.padding ?? [0, 0];
          raw.fitBounds(b, { top: tl[1], left: tl[0], bottom: br[1], right: br[0] });
          if (o?.maxZoom && raw.getZoom() > o.maxZoom) raw.setZoom(o.maxZoom, false);
        },
        getCenter: c0,
        getZoom: () => raw.getZoom() as number,
        project: (p: LL, z: number) => project(p, z),
        unproject: (q: Pt, z: number) => unproject(q, z),
        containerPointToLatLng(p: [number, number]) {
          return plain(raw.getProjection().fromOffsetToCoord(new nm.Point(p[0], p[1])));
        },
        invalidateSize() {
          if (el.clientWidth && el.clientHeight) raw.setSize(new nm.Size(el.clientWidth, el.clientHeight));
        },
        remove() {
          authFail = null;
          raw.destroy();
        },
      };
      return M;
    },
  };
}
