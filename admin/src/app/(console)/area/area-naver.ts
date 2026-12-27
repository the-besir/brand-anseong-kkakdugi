// 네이버 지도(NCP Maps JS v3)를 상권 지도에서 쓰는 Leaflet 모양 그대로 감싼다.
// area-map.tsx 는 Leaflet API(map · marker · divIcon · circle · polygon · polyline · flyTo · fitBounds …)로 그리므로
// 쓰는 부분만 같은 이름으로 맞춰 두면 그리기 · 핀 · 반경 코드를 고치지 않아도 된다.
import type { LL, Leaflet } from './area-geo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
type W = Window & { naver?: N; navermap_authFailure?: () => void };

let naverP: Promise<N> | null = null;
let authFail: (() => void) | null = null;
/** 다른 화면(출근 위치 핀 등)이 네이버 지도를 쓸 때 인증 실패를 받는다 */
export const onNaverAuthFail = (fn: (() => void) | null) => {
  authFail = fn;
};

/** maps.js 를 한 번만 붙인다. 키가 틀리거나 주소가 등록되지 않았으면 onAuthFail 이 불린다 */
export function loadNaver(keyId: string): Promise<N> {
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

const DASH = (o: { dashArray?: string }) => (o.dashArray ? 'shortdash' : 'solid');

/** Leaflet 대신 쓰는 네이버 지도 묶음. onAuthFail: 키 인증 실패(등록 안 된 주소 등) */
export async function loadNaverAsLeaflet(keyId: string, onAuthFail: () => void): Promise<Leaflet> {
  const nm = await loadNaver(keyId);
  authFail = onAuthFail;
  const ll = (p: LL) => new nm.LatLng(p[0], p[1]);
  const plain = (c: N) => ({ lat: c.lat() as number, lng: c.lng() as number });

  /** 겹(마커 · 도형) 하나. Leaflet 의 addTo · on · bindTooltip · remove 만 */
  function layer(make: (map: N) => N, vector: boolean) {
    let obj: N = null;
    let owner: N = null;
    const clicks: (() => void)[] = [];
    let tip = '';
    const L = {
      addTo(m: N) {
        owner = m;
        obj = make(m.raw);
        if (clicks.length || tip) wire();
        return L;
      },
      on(ev: string, fn: () => void) {
        if (ev === 'click') clicks.push(fn);
        if (obj) wire();
        return L;
      },
      bindTooltip(html: string) {
        tip = html;
        if (obj) wire();
        return L;
      },
      remove() {
        tipM?.setMap(null);
        obj?.setMap(null);
        obj = null;
      },
    };
    let wired = false;
    let tipM: N = null;
    function wire() {
      if (wired || !obj) return;
      wired = true;
      if (vector) obj.setOptions('clickable', true);
      nm.Event.addListener(obj, 'click', (e: N) => {
        clicks.forEach((f) => f());
        // Leaflet 도형 클릭은 지도 클릭으로도 올라간다 (그리는 중이면 꼭짓점을 찍게)
        if (vector && e?.coord) owner?.fire('click', e.coord);
      });
      if (tip && vector) {
        nm.Event.addListener(obj, 'mousemove', (e: N) => {
          if (!tipM)
            tipM = new nm.Marker({
              map: owner.raw,
              position: e.coord,
              clickable: false,
              icon: { content: `<span class="pin" style="pointer-events:none;background:#141519">${tip}</span>`, anchor: new nm.Point(-12, -8) },
            });
          else tipM.setPosition(e.coord);
        });
        nm.Event.addListener(obj, 'mouseout', () => {
          tipM?.setMap(null);
          tipM = null;
        });
      }
    }
    return L;
  }

  const shape = (o: { color?: string; weight?: number; dashArray?: string; fillOpacity?: number }) => ({
    strokeColor: o.color ?? '#3388ff',
    strokeWeight: o.weight ?? 3,
    strokeStyle: DASH(o),
    fillColor: o.color ?? '#3388ff',
    fillOpacity: o.fillOpacity ?? 0.2,
    clickable: false,
  });

  return {
    naver: true,
    divIcon: (o: { html: string }) => o,
    tileLayer: () => ({ addTo: () => null }),
    marker: (p: LL, o: { icon: { html: string } }) =>
      layer((map) => new nm.Marker({ map, position: ll(p), icon: { content: o.icon.html, anchor: new nm.Point(0, 0) } }), false),
    circle: (p: LL, o: N) => layer((map) => new nm.Circle({ map, center: ll(p), radius: o.radius, ...shape(o) }), true),
    polygon: (P: LL[], o: N) => layer((map) => new nm.Polygon({ map, paths: [P.map(ll)], ...shape(o) }), true),
    polyline: (P: LL[], o: N) =>
      layer((map) => new nm.Polyline({ map, path: P.map(ll), strokeColor: o.color, strokeWeight: o.weight ?? 3, strokeStyle: DASH(o), clickable: false }), true),
    map(el: HTMLElement, o: { zoomControl?: boolean }) {
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      const raw = new nm.Map(el, {
        center: new nm.LatLng(37.2, 127.1),
        zoom: 9,
        zoomControl: !!o.zoomControl,
        zoomControlOptions: { position: nm.Position.TOP_LEFT, style: nm.ZoomControlStyle.SMALL },
        mapDataControl: false,
        scaleControl: true,
      });
      const subs: ((e: { latlng: { lat: number; lng: number } }) => void)[] = [];
      nm.Event.addListener(raw, 'click', (e: N) => M.fire('click', e.coord));
      const M = {
        raw,
        fire(ev: string, coord: N) {
          if (ev === 'click') subs.forEach((f) => f({ latlng: plain(coord) }));
        },
        on(ev: string, fn: (e: { latlng: { lat: number; lng: number } }) => void) {
          if (ev === 'click') subs.push(fn);
          return M;
        },
        setView(c: LL, z: number) {
          raw.setCenter(ll(c));
          raw.setZoom(z, false);
          return M;
        },
        removeLayer(l: { remove: () => void }) {
          l.remove();
        },
        flyTo(c: LL, z: number) {
          raw.morph(ll(c), z, { duration: 600 });
        },
        fitBounds(P: LL[], o?: { padding?: [number, number]; maxZoom?: number }) {
          if (!P.length) return;
          const b = new nm.LatLngBounds(ll(P[0]), ll(P[0]));
          P.forEach((p) => b.extend(ll(p)));
          const pad = o?.padding?.[0] ?? 0;
          raw.fitBounds(b, { top: pad, right: pad, bottom: pad, left: pad });
          if (o?.maxZoom && raw.getZoom() > o.maxZoom) raw.setZoom(o.maxZoom, false);
        },
        getCenter: () => plain(raw.getCenter()),
        getZoom: () => raw.getZoom() as number,
        containerPointToLatLng(p: [number, number]) {
          return plain(raw.getProjection().fromOffsetToCoord(new nm.Point(p[0], p[1])));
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
