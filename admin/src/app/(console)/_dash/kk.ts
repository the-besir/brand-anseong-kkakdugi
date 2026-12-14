/**
 * 대시보드 · 브리핑 공용: 기존 본사앱(v12.27)의 날짜 · 숫자 표기 · 차트 문자열 함수를 그대로 옮긴 것.
 * 금액은 기존처럼 "만원" 단위 숫자로 다룬다(API 는 원 → 불러올 때 1만으로 나눔).
 */

export const DOW = ['일', '월', '화', '수', '목', '금', '토'];

// ───────── 날짜 (한국 시간)
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const ymNow = () => today().slice(0, 7);
export const kstHour = () =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false }).format(new Date())) % 24;
export const addDays = (ds: string, n: number) => {
  const d = new Date(`${ds}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
export const dimOf = (ym: string) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate();
export const dow = (ds: string) => new Date(`${ds}T12:00:00Z`).getUTCDay();
export const dLabel = (ds: string) => {
  const [, m, d] = ds.split('-').map(Number);
  return `${m}/${d}(${DOW[dow(ds)]})`;
};
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
export const greeting = (hr = kstHour()) =>
  hr < 6 ? '늦은 밤이에요' : hr < 11 ? '좋은 아침이에요' : hr < 14 ? '점심 맛있게 드세요' : hr < 18 ? '좋은 오후예요' : '오늘도 수고 많으셨어요';

// ───────── 숫자 표기 (기존 fmt · man · eok · pctS · speakMan)
export const sum = (a: number[]) => a.reduce((x, y) => x + (Number(y) || 0), 0);
export const fmt = (n: number | null | undefined, d = 0) =>
  n == null || isNaN(n) ? '—' : Number(n).toLocaleString('ko-KR', { maximumFractionDigits: d });
export const man = (n: number | null | undefined) => {
  if (n == null || isNaN(n)) return '—';
  const a = Math.abs(n),
    sg = n < 0 ? '-' : '';
  if (a >= 10000) {
    const e = Math.floor(a / 10000),
      r = Math.round((a - e * 10000) * 10) / 10;
    return sg + e + '억' + (r >= 0.05 ? ' ' + fmt(r, r % 1 ? 1 : 0) + '만' : '');
  }
  return fmt(n, a % 1 ? 1 : 0) + '만';
};
export const eok = (n: number | null | undefined) =>
  n == null || isNaN(n) ? '—' : Math.abs(n) >= 10000 ? Math.round(n / 1000) / 10 + '억' : fmt(n) + '만';
export const pctS = (p: number | null | undefined, d = 1) =>
  p == null || !isFinite(p) ? '—' : (p > 0 ? '+' : '') + (p * 100).toFixed(d) + '%';
export const won = (v: number) => `${fmt(v)}원`;
export function speakMan(v: number | null | undefined) {
  if (v == null) return '자료 없음';
  v = Math.round(v);
  if (!v) return '0원';
  const e = Math.floor(v / 10000),
    r = v % 10000;
  return (e ? e + '억 ' : '') + (r ? fmt(r) + '만 ' : '') + '원';
}
/** HTML 이스케이프 (차트 문자열에 매장명을 넣을 때) */
export const h = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// ───────── 차트 (기존 lineChart · spark · donutSVG · heatColor 그대로)
export interface Series {
  name: string;
  color: string;
  data: (number | null)[];
  w?: number;
  dash?: boolean;
  lab?: 'below' | 'above';
  labIdx?: number;
  labPre?: string;
  labColor?: string;
  labSize?: number;
  labBold?: boolean;
}
export function lineChart(labels: string[], series: Series[], hgt = 190) {
  const W = 640,
    H = hgt,
    P = 28;
  const all = series.flatMap((s) => s.data).filter((v): v is number => v != null);
  if (!all.length) return '<div class="empty">데이터 없음</div>';
  const mx = Math.max(...all) * 1.06,
    mn = Math.min(...all) * 0.7;
  const x = (i: number) => P + (i * (W - P * 2)) / (labels.length - 1 || 1);
  const y = (v: number) => H - 22 - ((v - mn) / (mx - mn || 1)) * (H - 40);
  const grid = [0, 0.33, 0.66, 1]
    .map((f) => {
      const v = mn + (mx - mn) * f;
      return `<line x1="${P}" x2="${W - P}" y1="${y(v)}" y2="${y(v)}" stroke="#222226"/><text x="${P - 4}" y="${y(v) + 3}" fill="#5f5f66" font-size="9" text-anchor="end">${eok(Math.round(v))}</text>`;
    })
    .join('');
  const short = (v: number) => (v >= 10000 ? Math.round(v / 1000) / 10 + '억' : fmt(Math.round(v)) + '만');
  const lines = series
    .map((s) => {
      const pts = s.data.map((v, i) => (v == null ? null : [x(i), y(v)]));
      let d = '';
      pts.forEach((p, i) => {
        if (!p) return;
        d += (d && pts[i - 1] ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
      });
      const tx = (p: number[] | null, i: number) =>
        !s.lab || !p || (s.labIdx != null && s.labIdx !== i)
          ? ''
          : `<text x="${p[0]}" y="${s.lab === 'below' ? p[1] + 13 : p[1] - 6}" fill="${s.labColor || s.color}" font-size="${s.labSize || 10.5}" font-weight="${s.labBold ? 700 : 500}" text-anchor="middle" paint-order="stroke" style="stroke:var(--chartbg);stroke-width:3px">${(s.labPre || '') + short(s.data[i]!)}</text>`;
      return (
        `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.w || 2}" ${s.dash ? 'stroke-dasharray="4 4"' : ''}/>` +
        pts
          .map((p, i) =>
            p
              ? `<circle cx="${p[0]}" cy="${p[1]}" r="2.6" fill="${s.color}"><title>${labels[i]} ${h(s.name)}: ${man(s.data[i])}</title></circle>` + tx(p, i)
              : '',
          )
          .join('')
      );
    })
    .join('');
  const lx = labels.map((l, i) => `<text x="${x(i)}" y="${H - 6}" fill="#7a7a80" font-size="10" text-anchor="middle">${l}</text>`).join('');
  return `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${h(s.name)}</span>`).join('')}</div><svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block">${grid}${lines}${lx}</svg>`;
}
export function spark(vals: (number | null)[], w = 84, hh = 22, color = '#e5432f') {
  const v = vals.filter((x): x is number => x != null);
  if (v.length < 2) return '';
  const mx = Math.max(...v),
    mn = Math.min(...v);
  const pts = vals
    .map((x, i) => (x == null ? null : [(i / (vals.length - 1)) * w, hh - 2 - ((x - mn) / (mx - mn || 1)) * (hh - 4)]))
    .filter((p): p is number[] => !!p);
  return `<svg width="${w}" height="${hh}"><polyline points="${pts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="1.6"/></svg>`;
}
export const DXP = ['#ff4b2b', '#ff8a3d', '#fbbf24', '#34d399', '#38bdf8', '#818cf8', '#c084fc', '#f472b6', '#94a3b8', '#a3e635'];
export interface Part {
  n: string;
  v: number;
  c: string;
}
export function donutSVG(parts: Part[], size = 168, thick = 22, center = '') {
  const tot = sum(parts.map((p) => p.v)) || 1;
  let a = -Math.PI / 2;
  const r = size / 2 - thick / 2,
    c = size / 2;
  const arcs = parts
    .filter((p) => p.v > 0)
    .map((p) => {
      const ang = (p.v / tot) * Math.PI * 2;
      if (ang >= Math.PI * 2 - 1e-6)
        return `<circle cx="${c}" cy="${c}" r="${r}" stroke="${p.c}" stroke-width="${thick}" fill="none"><title>${h(p.n)}</title></circle>`;
      const x1 = c + r * Math.cos(a),
        y1 = c + r * Math.sin(a);
      a += ang;
      const x2 = c + r * Math.cos(a),
        y2 = c + r * Math.sin(a);
      return `<path class="dseg" d="M${x1.toFixed(2)} ${y1.toFixed(2)} A${r} ${r} 0 ${ang > Math.PI ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}" stroke="${p.c}" stroke-width="${thick}" fill="none"><title>${h(p.n)} ${Math.round((p.v / tot) * 100)}%</title></path>`;
    })
    .join('');
  return `<div class="donut" style="width:${size}px;height:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${c}" cy="${c}" r="${r}" stroke="rgba(127,127,127,.13)" stroke-width="${thick}" fill="none"/>${arcs}</svg><div class="dc">${center}</div></div>`;
}
export function dxLegend(parts: Part[], unit: (v: number) => string) {
  const tot = sum(parts.map((p) => p.v)) || 1;
  return (
    '<div class="dxl">' +
    parts
      .map(
        (p) =>
          `<div class="row"><i style="background:${p.c}"></i><span class="grow sm">${h(p.n)}</span><b class="sm">${unit(p.v)}</b><span class="xs mut" style="width:38px;text-align:right">${Math.round((p.v / tot) * 100)}%</span></div>`,
      )
      .join('') +
    '</div>'
  );
}
export function heatColor(p: number | null) {
  if (p == null) return 'transparent';
  const x = Math.max(-0.5, Math.min(0.5, p));
  return x < 0 ? `rgba(255,92,92,${(0.12 + -x * 1.3).toFixed(2)})` : `rgba(52,211,153,${(0.12 + x * 1.3).toFixed(2)})`;
}

/** 공용 아이콘에 없는 기존 아이콘 (svg(k) 와 같은 모양) */
export const XICON: Record<string, string> = {
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  menu: '<path d="M7 3v8a2 2 0 0 0 2 2v8M5 3v5M9 3v5"/><path d="M17 21V3c-2 0-3 2-3 5v5h3"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>',
  insta: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".8"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  clip: '<path d="M21 11.5l-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.3 3.3 0 0 1 4.7 4.7l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/>',
};
