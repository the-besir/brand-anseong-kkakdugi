/**
 * 내 목소리로 "깍두기야" 알아듣기 (휴대폰 안에서, 서버로 보내지 않음).
 * 음성 설정에서 "깍두기야"를 몇 번 녹음해 소리 모양(MFCC)을 견본으로 저장하고,
 * 말소리 구간이 들어오면 앞부분을 견본과 DTW 로 비교해 거리(작을수록 비슷)를 낸다.
 * 견본은 이 기기에만 둔다 (마이크 · 장소마다 소리가 달라서).
 */

const SR = 16000;
const FRAME = 400; // 25ms
const HOP = 160; // 10ms
const NFFT = 512;
const NMEL = 26;
const NCEP = 12; // c1..c12 (c0 = 크기는 뺀다)
const KEY = 'kk.wakeTpl';

export type Feat = number[][]; // [프레임][NCEP]
export type Sens = 'loose' | 'normal' | 'strict';
export type WakeTpl = {
  v: 1;
  /** 직접 녹음한 견본 */
  tpls: Feat[];
  /** 부를 때 들은 것 중 맞았던 것 (최근 것부터, 몇 개만) */
  learned: Feat[];
  /** 직접 녹음한 견본끼리의 거리로 정한 기준 */
  base: number;
  sens: Sens;
  at: string;
};

// ───────── 소리 → 특징
let MELS: Float32Array[] | null = null;
let HAMM: Float32Array | null = null;
let DCT: Float32Array[] | null = null;

const hz2mel = (h: number) => 2595 * Math.log10(1 + h / 700);
const mel2hz = (m: number) => 700 * (10 ** (m / 2595) - 1);

function init() {
  if (MELS) return;
  HAMM = new Float32Array(FRAME);
  for (let i = 0; i < FRAME; i++)
    HAMM[i] = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (FRAME - 1));
  const lo = hz2mel(60),
    hi = hz2mel(7600);
  const pts = Array.from({ length: NMEL + 2 }, (_, i) =>
    Math.floor(((NFFT + 1) * mel2hz(lo + ((hi - lo) * i) / (NMEL + 1))) / SR),
  );
  MELS = [];
  for (let m = 1; m <= NMEL; m++) {
    const f = new Float32Array(NFFT / 2 + 1);
    for (let k = pts[m - 1]; k < pts[m]; k++)
      f[k] = (k - pts[m - 1]) / Math.max(1, pts[m] - pts[m - 1]);
    for (let k = pts[m]; k < pts[m + 1]; k++)
      f[k] = (pts[m + 1] - k) / Math.max(1, pts[m + 1] - pts[m]);
    MELS.push(f);
  }
  DCT = [];
  for (let c = 1; c <= NCEP; c++) {
    const d = new Float32Array(NMEL);
    for (let m = 0; m < NMEL; m++)
      d[m] = Math.cos((Math.PI * c * (m + 0.5)) / NMEL);
    DCT.push(d);
  }
}

/** 제자리 FFT (re · im 길이 NFFT) */
function fft(re: Float32Array, im: Float32Array) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/**
 * 16kHz 소리 → 특징. 앞뒤 조용한 곳을 잘라 내고, maxSec 가 있으면 말 시작부터 그만큼만 본다.
 * 반환: 특징과 잘라 낸 말 길이(초). 말이 너무 짧으면 null
 */
export function features(
  pcm: Float32Array,
  maxSec?: number,
): { f: Feat; sec: number; total: number } | null {
  const p = prep(pcm);
  if (!p) return null;
  const seg = maxSec ? p.raw.slice(0, Math.round(maxSec * 100) + 4) : p.raw;
  return { f: cmvn(seg), sec: seg.length / 100, total: p.total };
}

/** 프레임마다 켑스트럼 (앞뒤 조용한 곳을 잘라 냄) */
function prep(pcm: Float32Array): { raw: number[][]; total: number } | null {
  init();
  const n = Math.floor((pcm.length - FRAME) / HOP) + 1;
  if (n < 10) return null;
  const re = new Float32Array(NFFT),
    im = new Float32Array(NFFT);
  const raw: number[][] = [];
  const en: number[] = [];
  for (let t = 0; t < n; t++) {
    re.fill(0);
    im.fill(0);
    const o = t * HOP;
    let e = 0;
    for (let i = 0; i < FRAME; i++) {
      const x = pcm[o + i] - 0.97 * (o + i > 0 ? pcm[o + i - 1] : 0);
      re[i] = x * HAMM![i];
      e += pcm[o + i] * pcm[o + i];
    }
    en.push(e / FRAME);
    fft(re, im);
    const logm = new Float32Array(NMEL);
    for (let m = 0; m < NMEL; m++) {
      const f = MELS![m];
      let s = 0;
      for (let k = 0; k <= NFFT / 2; k++)
        if (f[k]) s += f[k] * (re[k] * re[k] + im[k] * im[k]);
      logm[m] = Math.log(s + 1e-8);
    }
    raw.push(
      DCT!.map((d) => {
        let s = 0;
        for (let m = 0; m < NMEL; m++) s += d[m] * logm[m];
        return s;
      }),
    );
  }
  // 말소리 구간: 가장 큰 소리의 -30dB 보다 큰 첫 프레임 ~ 마지막 프레임
  const mx = Math.max(...en);
  const thr = mx * 10 ** -3;
  let a = en.findIndex((e) => e > thr);
  let b = n - 1 - [...en].reverse().findIndex((e) => e > thr);
  if (a < 0 || b - a < 15) return null;
  const total = (b - a + 1) / 100;
  a = Math.max(0, a - 2);
  b = Math.min(n - 1, b + 2);
  return { raw: raw.slice(a, b + 1), total };
}

/** 평균 · 분산 맞추기 (마이크 · 거리 차이 줄이기) */
function cmvn(seg: number[][]): Feat {
  const mean = new Array(NCEP).fill(0),
    sd = new Array(NCEP).fill(0);
  for (const v of seg) v.forEach((x, i) => (mean[i] += x / seg.length));
  for (const v of seg)
    v.forEach((x, i) => (sd[i] += (x - mean[i]) ** 2 / seg.length));
  return seg.map((v) =>
    v.map(
      (x, i) =>
        Math.round(((x - mean[i]) / Math.sqrt(sd[i] + 1e-6)) * 100) / 100,
    ),
  );
}

/**
 * 견본(tpl) 전체가 들은 소리(x) 앞부분과 얼마나 다른지. 시작은 맞추고 끝은 자유(뒤에 명령이 이어져도 된다).
 * 반환은 프레임당 평균 거리 (같은 사람 같은 말이 대략 2~3, 다른 말은 4 이상)
 */
export function dist(tpl: Feat, x: Feat) {
  const n = tpl.length,
    m = x.length;
  if (!n || !m) return Infinity;
  const band = Math.max(8, Math.round(n * 0.5));
  let prev = new Float64Array(m).fill(Infinity);
  let cur = new Float64Array(m);
  const d = (i: number, j: number) => {
    const a = tpl[i],
      b = x[j];
    let s = 0;
    for (let k = 0; k < a.length; k++) s += (a[k] - b[k]) ** 2;
    return Math.sqrt(s / a.length);
  };
  for (let i = 0; i < n; i++) {
    cur.fill(Infinity);
    const lo = Math.max(0, i - band),
      hi = Math.min(m - 1, i + band);
    for (let j = lo; j <= hi; j++) {
      const c = d(i, j);
      if (i === 0 && j === 0) {
        cur[j] = c;
        continue;
      }
      const best = Math.min(
        i > 0 ? prev[j] + c : Infinity, // 견본만 앞으로
        i > 0 && j > 0 ? prev[j - 1] + c : Infinity, // 같이
        j > 0 ? cur[j - 1] + c : Infinity, // 들은 것만 앞으로
      );
      cur[j] = best;
    }
    [prev, cur] = [cur, prev];
  }
  // 끝은 견본 길이의 0.6~1.6배 사이 아무 데나 (말 빠르기 차이)
  let best = Infinity;
  for (let j = Math.floor(n * 0.6); j < Math.min(m, Math.ceil(n * 1.6)); j++)
    best = Math.min(best, prev[j] / (n + j + 1));
  return best * 2;
}

/** 들은 소리와 견본들 중 가장 가까운 거리 */
export function score(t: WakeTpl, pcm: Float32Array) {
  const all = [...t.tpls, ...t.learned];
  const maxLen = Math.max(...all.map((f) => f.length)) / 100;
  const p = prep(pcm);
  if (!p) return null;
  // 뒤에 명령이 바로 이어지면 앞부분만 봐야 견본과 맞는다: 길이를 몇 가지로 잘라 보고 가장 가까운 것
  const wins = [0.9, 1.15, 1.5]
    .map((w) => Math.round(maxLen * w * 100) + 4)
    .filter((n, i) => i === 0 || n < p.raw.length + 10)
    .map((n) => cmvn(p.raw.slice(0, n)));
  const ds = all
    .map((f) => Math.min(...wins.map((x) => dist(f, x))))
    .sort((a, b) => a - b);
  // 가장 가까운 두 개의 평균 (하나만 우연히 가까운 것 줄이기)
  const s = ds.length > 1 ? (ds[0] + ds[1]) / 2 : ds[0];
  return { s, total: p.total, tplSec: maxLen };
}

const SENS: Record<Sens, number> = { loose: 1.25, normal: 1.08, strict: 0.92 };
/** 이보다 가까우면 바로 부른 것으로 */
export const threshold = (t: WakeTpl) => t.base * SENS[t.sens];

/** 견본끼리의 거리로 기준을 정한다. 다른 것과 너무 다른 녹음은 뺀다 */
export function build(feats: Feat[], sens: Sens = 'normal'): WakeTpl | null {
  if (feats.length < 3) return null;
  const pair = feats.map((a, i) =>
    feats.filter((_, j) => j !== i).map((b) => (dist(a, b) + dist(b, a)) / 2),
  );
  const avg = pair.map((p) => p.reduce((x, y) => x + y, 0) / p.length);
  const med = [...avg].sort((a, b) => a - b)[Math.floor(avg.length / 2)];
  const keep = feats.filter((_, i) => avg[i] <= med * 1.4);
  if (keep.length < 3) return null;
  const ds: number[] = [];
  keep.forEach((a, i) =>
    keep.forEach((b, j) => {
      if (i < j) ds.push((dist(a, b) + dist(b, a)) / 2);
    }),
  );
  const mean = ds.reduce((x, y) => x + y, 0) / ds.length;
  const sd = Math.sqrt(ds.reduce((x, y) => x + (y - mean) ** 2, 0) / ds.length);
  return {
    v: 1,
    tpls: keep,
    learned: [],
    base: mean + 1.5 * sd,
    sens,
    at: new Date().toISOString(),
  };
}

// ───────── 저장 (이 기기)
let CACHE: WakeTpl | null | undefined;
export function loadTpl(): WakeTpl | null {
  if (CACHE !== undefined) return CACHE;
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as WakeTpl | null;
    CACHE = t?.v === 1 && t.tpls?.length >= 3 ? t : null;
  } catch {
    CACHE = null;
  }
  return CACHE;
}
export function saveTpl(t: WakeTpl | null) {
  CACHE = t;
  if (t) localStorage.setItem(KEY, JSON.stringify(t));
  else localStorage.removeItem(KEY);
}

/** 서버 받아쓰기로 "깍두기야"가 맞았던 소리를 배운다 (최근 4개까지) */
export function learn(pcm: Float32Array) {
  const t = loadTpl();
  if (!t) return;
  const x = features(pcm);
  if (!x || x.total > 1.6) return; // "깍두기야"만 말한 것만
  saveTpl({ ...t, learned: [x.f, ...t.learned].slice(0, 4) });
}
