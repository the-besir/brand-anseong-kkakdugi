'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/**
 * 읽어주기 + 자막 팝업 (기존 speakText · vpPlay · vpRender).
 * 서버 AI 목소리(/tts, Gemini)를 문장 묶음 단위로 받아 이어 읽고, 못 받으면 기기 여성 목소리로 읽는다.
 * 받은 목소리는 IndexedDB(kk-tts)에 남겨 같은 글은 다시 만들지 않는다.
 */

const SILENT =
  'data:audio/mpeg;base64,SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYzLjEuMTAwAAAAAAAAAAAAAAD/83DAAAAAAAAAAAAASW5mbwAAAA8AAAAIAAAD+gBHR0dHR0dHR0dHR0diYmJiYmJiYmJiYmJ8fHx8fHx8fHx8fHx8lpaWlpaWlpaWlpaWsbGxsbGxsbGxsbGxscvLy8vLy8vLy8vLy+Xl5eXl5eXl5eXl5eX///////////////8AAAAATGF2YzYzLjEuAAAAAAAAAAAAAAAAJALUAAAAAAAAA/phuR6rAAAAAAAAAAAAAAAAAP/zQMQAAAADSAAAAABMQU1FMy45OS41VVVVVVVVVVVVTEFNRTMuOTkuNVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxFsAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuOTkuNVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy45OS41VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy45OS41VVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80DEpAAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjk5LjVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsSjAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjk5LjVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV';

type Group = { ix: number[]; b64?: string; err?: string; p: Promise<string> };
const VP = {
  parts: [] as string[],
  idx: -1,
  title: '',
  paused: false,
  mode: '' as '' | 'group' | 'synth' | 'none',
  my: 0,
  done: false,
  loading: false,
  waiting: false,
  voiceName: '',
  src: '',
  groups: null as Group[] | null,
  /** 깍두기 화면이 가사처럼 보여 줄 때: 오른쪽 아래 읽기 창은 띄우지 않는다 */
  inline: false,
};
let TTSA: HTMLAudioElement | null = null;
/** 깍두기 부를 때 효과음 (읽어주기와 따로) */
let CHA: HTMLAudioElement | null = null;
const CHIME: Record<string, string> = {};
/** 띵-동 두 음 (0.32초). 부를 때는 올라가고(open), 닫을 때는 내려간다(close). 파일 없이 만들어 WAV 로 */
function chimeUri(kind: 'open' | 'close' | 'listen' = 'open') {
  if (CHIME[kind]) return CHIME[kind];
  // listen: 말할 차례라는 짧은 '삐' 한 번
  const [f1, f2, vol] = kind === 'open' ? [880, 1318.5, 0.45] : kind === 'close' ? [1318.5, 880, 0.36] : [1568, 0, 0.4];
  const sr = 22050,
    n = Math.floor(sr * (kind === 'listen' ? 0.16 : 0.32));
  const pcm = new Int16Array(n);
  const tone = (f: number, t0: number, len: number, i: number) => {
    const t = i / sr - t0;
    if (t < 0 || t > len) return 0;
    const env = Math.min(1, t / 0.006) * Math.exp(-t * 9);
    return env * (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t));
  };
  for (let i = 0; i < n; i++)
    pcm[i] = Math.max(-1, Math.min(1, vol * (tone(f1, 0, 0.32, i) + (f2 ? tone(f2, 0.11, 0.21, i) : 0)))) * 0x7fff;
  const b = new ArrayBuffer(44 + n * 2);
  const v = new DataView(b);
  const w = (o: number, x: string) => [...x].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  w(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, n * 2, true);
  new Int16Array(b, 44).set(pcm);
  const u = new Uint8Array(b);
  let str = '';
  for (let k = 0; k < u.length; k += 0x8000) str += String.fromCharCode(...u.subarray(k, k + 0x8000));
  return (CHIME[kind] = 'data:audio/wav;base64,' + btoa(str));
}
/** 깍두기가 알아들었다는 효과음 (close: 닫을 때) */
export async function playChime(kind: 'open' | 'close' | 'listen' = 'open'): Promise<SoundReport> {
  if (!CHA) {
    CHA = new Audio();
    CHA.setAttribute('playsinline', '');
  }
  CHA.volume = 0.8;
  const e = await playEl(CHA, chimeUri(kind), false);
  return e ? { ok: false, how: 'chime', err: e } : { ok: true, how: 'chime' };
}
/** 짧은 말 AI 목소리를 미리 받아 둔다 (부를 때 바로 나오게) */
export function prefetchShort(text: string) {
  void ttsGet([text], ttsVoice()).catch(() => {});
}
let TTSN = 0;

// ───────── 화면 갱신 구독
let ver = 0;
const subs = new Set<() => void>();
const emit = () => {
  ver++;
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};
/** 읽어주기 상태가 바뀔 때마다 다시 그린다 */
export const useVoice = () =>
  useSyncExternalStore(
    subscribe,
    () => ver,
    () => 0,
  );
export const speaking = () => !!VP.parts.length && !VP.done && !VP.paused;
export const speakingTitle = () => (VP.parts.length && !VP.done ? VP.title : '');
/** 지금 읽는 문장들과 위치 (깍두기 화면 가사) */
export const speechLines = () => ({ parts: VP.parts, idx: VP.idx, loading: VP.loading, done: VP.done, inline: VP.inline });
/**
 * 읽던 대답이 도중에 끊겼는지: 재생 실패로 멈췄거나(playFail), 휴대폰이 소리를 빼앗아 재생이 멈춘 채로 있음.
 * 읽는 중 "깍두기야"를 듣는 음성 인식이 소리를 빼앗으면 이렇게 된다 (wake.tsx bargeIn 이 다시 부른 것으로 본다)
 */
export const readingHalted = () =>
  VP.parts.length > 0 && !VP.done && (VP.paused || (VP.mode === 'group' && !!TTSA && TTSA.paused && !VP.waiting && !VP.loading));
/** 읽는 중 듣기가 켜져 있으면 '소리를 재생하지 못했어요' 알림을 띄우지 않는다 (바로 다시 듣기로 넘어가서) */
let FAIL_QUIET = false;
export const setPlayFailQuiet = (b: boolean) => {
  FAIL_QUIET = b;
};

// ───────── 설정 (기존 D.settings 대신 이 기기 localStorage)
function ttsSet<T>(k: string, def: T): T {
  try {
    const l = localStorage.getItem('kk.' + k);
    return l == null ? def : (JSON.parse(l) as T);
  } catch {
    return def;
  }
}
export const ttsRate = () => Number(ttsSet('ttsRate', 1.2)) || 1.2;
export const ttsBright = () => ttsSet<boolean>('ttsBright', true) !== false;
export const ttsVoice = () => ttsSet('ttsVoice', 'Autonoe');
/** 음성 설정 탭에서 바꾼다 (이 기기) */
export function setTts(k: 'ttsRate' | 'ttsBright' | 'ttsVoice', v: number | boolean | string) {
  try {
    localStorage.setItem('kk.' + k, JSON.stringify(v));
  } catch {}
  ttsApplyRate();
  emit();
}
export const VOICES: Record<string, string> = {
  Autonoe: '밝고 상냥한',
  Laomedeia: '신나고 경쾌한',
  Zephyr: '산뜻하고 또렷한',
  Leda: '상큼하고 어린',
  Aoede: '부드럽고 편안한',
  Sulafat: '따뜻한',
};
const vpVoiceLabel = () => 'AI 목소리 · ' + (VOICES[ttsVoice()] || ttsVoice());

function ttsApplyRate() {
  if (!TTSA) return;
  const wav = /^data:audio\/wav/.test(TTSA.src || '');
  const r = wav ? Math.min(ttsRate(), 1.3) : ttsRate(),
    keep = wav || !ttsBright();
  try {
    TTSA.defaultPlaybackRate = r;
    TTSA.playbackRate = r;
    TTSA.preservesPitch = keep;
  } catch {}
}
/** 아이폰은 사용자가 누른 순간에 소리를 한 번 내 둬야 그 뒤 자동 재생이 된다 */
function ttsUnlock() {
  try {
    if (!CHA) {
      CHA = new Audio();
      CHA.setAttribute('playsinline', '');
      CHA.src = SILENT;
      CHA.play()?.catch(() => {});
    }
    if (!TTSA) {
      TTSA = new Audio();
      TTSA.setAttribute('playsinline', '');
      TTSA.addEventListener('play', ttsApplyRate);
      TTSA.addEventListener('loadedmetadata', ttsApplyRate);
    }
    if (TTSA.paused && !(VP.mode === 'group' && VP.parts.length && TTSA.src === VP.src)) {
      TTSA.onended = TTSA.onerror = TTSA.ontimeupdate = null;
      TTSA.src = SILENT;
      TTSA.play()?.catch(() => {});
    }
  } catch {}
}
const ttsUri = (b: string) => 'data:audio/' + (b.startsWith('UklGR') ? 'wav' : 'mpeg') + ';base64,' + b;

/** 읽을 글 → 문장 조각 (한 조각 110자 안팎, 최대 12개) */
function ttsChunks(txt: string) {
  const out: string[] = [];
  String(txt || '')
    .replace(/[*#•]/g, '')
    .split(/\n+/)
    .forEach((line) => {
      const s = line.trim().replace(/^-\s+/, '');
      if (!s) return;
      let cur = '';
      s.split(/(?<=[.!?])\s+/).forEach((x) => {
        if (!cur) cur = x;
        else if (out.length && (cur + ' ' + x).length <= 110) cur += ' ' + x;
        else {
          out.push(cur);
          cur = x;
        }
        if (!out.length && cur) {
          out.push(cur);
          cur = '';
        }
      });
      if (cur) out.push(cur);
    });
  const fin: string[] = [];
  out.forEach((s) => {
    while (s.length > 180) {
      let cut = s.lastIndexOf(' ', 180);
      if (cut < 60) cut = 180;
      fin.push(s.slice(0, cut));
      s = s.slice(cut).trim();
    }
    if (s) fin.push(s);
  });
  return fin.slice(0, 12);
}
/** 첫 묶음은 짧게(빨리 시작), 둘째는 한 문장, 그 뒤는 320자씩 */
function ttsGroups(parts: string[]) {
  const G: number[][] = [];
  let cur: number[] = [],
    len = 0;
  const lim = () => (G.length === 0 ? 40 : G.length === 1 ? 1 : 320);
  parts.forEach((p, i) => {
    cur.push(i);
    len += p.length;
    if ((G.length === 1 && cur.length >= 1) || len >= lim()) {
      G.push(cur);
      cur = [];
      len = 0;
    }
  });
  if (cur.length) G.push(cur);
  return G;
}
/** 묶음 안 각 문장의 시작 위치(0~1) — 글자 수 비례 */
function grpMarks(ix: number[]) {
  const w = ix.map((i) => VP.parts[i].replace(/\s/g, '').length + 8);
  const tot = w.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  return w.map((x) => {
    const s = acc / tot;
    acc += x;
    return s;
  });
}

// ───────── 목소리 캐시
const TTSDB = {
  db: null as IDBDatabase | null,
  async open() {
    if (this.db) return this.db;
    this.db = await new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open('kk-tts', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('a');
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    return this.db;
  },
  async get(k: string): Promise<string | null> {
    try {
      const db = await this.open();
      return await new Promise((ok) => {
        const q = db.transaction('a').objectStore('a').get(k);
        q.onsuccess = () => ok(q.result ? (q.result as { b: string }).b : null);
        q.onerror = () => ok(null);
      });
    } catch {
      return null;
    }
  },
  async set(k: string, b: string) {
    try {
      const db = await this.open();
      await new Promise((ok) => {
        const tx = db.transaction('a', 'readwrite');
        tx.objectStore('a').put({ b, t: Date.now() }, k);
        tx.oncomplete = ok;
        tx.onerror = ok;
      });
      void this.prune();
    } catch {}
  },
  async prune() {
    try {
      const db = await this.open();
      const items = await new Promise<[IDBValidKey, number][]>((ok) => {
        const out: [IDBValidKey, number][] = [];
        const c = db.transaction('a').objectStore('a').openCursor();
        c.onsuccess = () => {
          const cu = c.result;
          if (cu) {
            out.push([cu.key, (cu.value as { t: number }).t]);
            cu.continue();
          } else ok(out);
        };
        c.onerror = () => ok(out);
      });
      if (items.length <= 60) return;
      items.sort((a, b) => a[1] - b[1]);
      const tx = db.transaction('a', 'readwrite');
      items.slice(0, items.length - 60).forEach(([k]) => tx.objectStore('a').delete(k));
    } catch {}
  },
};
function ttsHash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + '_' + s.length;
}
const TTSC = new Map<string, string>();
const TTSP = new Map<string, Promise<string>>();
function ttsGet(texts: string[], voice: string) {
  const key = 'v3|' + voice + '|' + ttsHash(texts.join('\n'));
  const c = TTSC.get(key);
  if (c) return Promise.resolve(c);
  const pend = TTSP.get(key);
  if (pend) return pend;
  const p = (async () => {
    let b = await TTSDB.get(key);
    if (!b) {
      const call = () => api<{ whole?: string }>('tts', { body: { texts, voice } });
      const r = await call().catch(call);
      b = r.whole || '';
      if (!b) throw new Error('AI 목소리 생성 실패');
      void TTSDB.set(key, b);
    }
    TTSC.set(key, b);
    if (TTSC.size > 24) TTSC.delete([...TTSC.keys()][0]);
    return b;
  })();
  TTSP.set(key, p);
  void p.finally(() => TTSP.delete(key)).catch(() => {});
  return p;
}

// ───────── 기기 목소리
function femaleVoice(strict?: boolean) {
  const vs = (typeof speechSynthesis !== 'undefined' ? speechSynthesis.getVoices() : []).filter((x) => /ko/i.test(x.lang));
  const F = /Yuna|유나|Sora|소라|Heami|해미|SunHi|선희|Jiyoung|Female|여성|Google 한국|Sandy|Shelley|Flo|Grandma/i;
  const M = /Minsu|민수|InJoon|인준|Male|남성|Jinho|Bong|Eddy|Reed|Rocko|Grandpa|Hyunsu|현수/i;
  return vs.find((v) => F.test(v.name) && !M.test(v.name)) || (strict ? null : vs.find((v) => !M.test(v.name)) || vs[0] || null);
}
function vpSynthOne(k: number, my: number) {
  if (typeof speechSynthesis === 'undefined') {
    setTimeout(() => {
      if (my === TTSN) vpPlay(k + 1);
    }, 2500);
    return;
  }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(VP.parts[k]);
  u.lang = 'ko-KR';
  const fv = femaleVoice(true) || femaleVoice();
  if (fv) u.voice = fv;
  u.rate = Math.min(1.4, 0.95 * ttsRate());
  u.pitch = 1.08;
  u.onend = () => {
    if (my === TTSN && !VP.paused) vpPlay(k + 1);
  };
  speechSynthesis.speak(u);
}

// ───────── 재생
const setSeg = (pct: number) => {
  const sb = document.getElementById('vpseg');
  if (sb) sb.style.width = Math.min(100, Math.max(0, pct)).toFixed(1) + '%';
};
const playFail = () => {
  VP.paused = true;
  emit();
  if (!FAIL_QUIET) toast('소리를 재생하지 못했어요. ▶ 버튼을 눌러 주세요', 3500);
};

function vpPlayGroup(k: number, my: number): void {
  const a = TTSA!;
  const g = VP.groups?.find((x) => x.ix.includes(k));
  if (!g) return vpPlay(VP.parts.length);
  if (g.b64 === undefined) {
    VP.waiting = true;
    emit();
    void g.p.then(() => {
      if (my === TTSN && !VP.paused) {
        VP.waiting = false;
        vpPlay(k);
      }
    });
    return;
  }
  VP.waiting = false;
  if (!g.b64) return vpSynthOne(k, my);
  const src = ttsUri(g.b64);
  const M = grpMarks(g.ix);
  const li = g.ix.indexOf(k);
  const go2 = () => {
    if (my !== TTSN) return;
    try {
      const d = a.duration;
      a.currentTime = d && isFinite(d) ? Math.max(0, M[li] * d - (li ? 0.15 : 0)) : 0;
    } catch {}
    ttsApplyRate();
    a.play()?.catch(playFail);
  };
  a.onended = () => {
    if (my === TTSN) vpPlay(g.ix[g.ix.length - 1] + 1);
  };
  a.onerror = () => {
    if (my === TTSN) {
      g.b64 = '';
      vpPlay(VP.idx);
    }
  };
  a.ontimeupdate = () => {
    if (my !== TTSN || !a.duration) return;
    const f = a.currentTime / a.duration;
    let j = 0;
    for (let x = 0; x < M.length; x++) if (f + 0.004 >= M[x]) j = x;
    const kk = g.ix[j];
    if (kk !== VP.idx && !VP.done) {
      VP.idx = kk;
      emit();
    }
    const nx = j + 1 < M.length ? M[j + 1] : 1;
    setSeg(((f - M[j]) / Math.max(0.0001, nx - M[j])) * 100);
  };
  VP.src = src;
  if (a.src !== src) {
    a.src = src;
    a.onloadedmetadata = () => {
      ttsApplyRate();
      go2();
      a.onloadedmetadata = null;
    };
    try {
      a.load();
    } catch {}
  } else go2();
}

function vpPlay(k: number): void {
  const my = VP.my;
  if (my !== TTSN) return;
  if (k >= VP.parts.length) {
    VP.done = true;
    VP.idx = VP.parts.length - 1;
    emit();
    return;
  }
  VP.idx = k;
  VP.done = false;
  VP.paused = false;
  emit();
  if (VP.mode === 'group') return vpPlayGroup(k, my);
  if (VP.mode === 'synth') return vpSynthOne(k, my);
  setTimeout(() => vpPlay(k + 1), 2500);
}

/** 글을 읽어 준다 (기존 speakText) */
export async function speakText(txt: string, title: string, o: { device?: boolean; inline?: boolean } = {}) {
  stopSpeak();
  const my = ++TTSN;
  const parts = ttsChunks(txt);
  if (!parts.length) return;
  ttsUnlock();
  Object.assign(VP, {
    parts,
    idx: 0,
    title: title || 'AI 비서',
    paused: false,
    mode: '',
    my,
    done: false,
    loading: true,
    waiting: false,
    voiceName: '',
    src: '',
    groups: null,
    inline: !!o.inline,
  });
  emit();
  // 빠른 대답: AI 목소리를 기다리지 않고 기기 목소리로. 기기 목소리가 없으면(안드로이드 앱 웹뷰) AI 목소리로
  if (o.device && typeof speechSynthesis !== 'undefined') {
    VP.loading = false;
    VP.mode = 'synth';
    VP.voiceName = femaleVoice(true) ? '기기 여성 목소리' : '기기 목소리';
    return vpPlay(0);
  }
  const voice = ttsVoice();
  const G: Group[] = ttsGroups(parts).map((ix) => {
    const g = { ix } as Group;
    g.p = ttsGet(
      ix.map((i) => parts[i]),
      voice,
    )
      .then((b) => (g.b64 = b))
      .catch((e: Error) => {
        g.b64 = '';
        g.err = e.message;
        return '';
      });
    return g;
  });
  VP.groups = G;
  const b0 = await G[0].p;
  if (my !== TTSN) return;
  VP.loading = false;
  if (b0) {
    VP.mode = 'group';
    VP.voiceName = vpVoiceLabel();
    return vpPlay(0);
  }
  // AI 목소리를 못 받으면 기기 여성 목소리로 끝까지 읽는다
  VP.mode = typeof speechSynthesis !== 'undefined' ? 'synth' : 'none';
  VP.voiceName = VP.mode === 'synth' ? (femaleVoice(true) ? '기기 여성 목소리' : '기기 목소리') : '음성 없음';
  if (VP.mode === 'none') toast(`AI 목소리를 받지 못했고 이 기기에는 기기 목소리가 없어 읽을 수 없어요${G[0].err ? ` (${G[0].err})` : ''}`, 5000);
  else if (/429|quota|RESOURCE_EXHAUSTED/i.test(G[0].err || '')) toast('오늘 AI 목소리 사용량을 다 써서 기기 목소리로 끝까지 읽어요', 4000);
  vpPlay(0);
}

/** 읽어 주고 다 읽거나 멈출 때까지 기다린다 (깍두기 호출이 대답 뒤 다음 차례를 정할 때) */
export function speakWait(txt: string, title: string, o: { device?: boolean; inline?: boolean } = {}): Promise<'done' | 'stop'> {
  void speakText(txt, title, o);
  const parts = VP.parts;
  if (!parts.length) return Promise.resolve('done');
  return new Promise((res) => {
    const chk = () => {
      if (VP.parts !== parts) return fin('stop');
      if (VP.done) fin('done');
    };
    const fin = (r: 'done' | 'stop') => {
      subs.delete(chk);
      res(r);
    };
    subs.add(chk);
  });
}

/** 팝업 없이 짧은 말 한마디 ("네, 말씀하세요"). AI 목소리를 못 받으면 기기 목소리, 늦어도 2.5초 안에 끝낸다 */
/** 짧은 소리 결과 (음성 설정 › 소리 시험 · 깍두기 화면에 이유 표시) */
export type SoundReport = { ok: boolean; how: 'ai' | 'device' | 'chime' | 'none'; err?: string; fetchMs?: number };
let LAST: SoundReport | null = null;
export const lastSound = () => LAST;
const errName = (e: unknown) => String((e as Error)?.name || (e as Error)?.message || e || '오류');

/** 오디오 요소로 재생하고 끝날 때까지. 시작을 못 하면 이유를 돌려준다 */
function playEl(a: HTMLAudioElement, src: string, rate = true): Promise<string | null> {
  return new Promise((done) => {
    let started = false;
    let fin = false;
    const finish = (err: string | null) => {
      if (fin) return;
      fin = true;
      clearTimeout(t0);
      clearTimeout(t1);
      a.onended = a.onerror = a.onplaying = null;
      done(err);
    };
    // 1.5초 안에 시작 못 하면 실패, 시작하면 길이 + 1초까지 기다린다
    const t0 = setTimeout(() => !started && finish('시작 못 함'), 1500);
    let t1: ReturnType<typeof setTimeout> | undefined;
    a.onended = () => finish(null);
    a.onerror = () => finish('재생 오류 ' + (a.error?.code ?? ''));
    a.onplaying = () => {
      started = true;
      const d = Number.isFinite(a.duration) ? a.duration : 4;
      t1 = setTimeout(() => finish(null), (d / Math.max(0.5, a.playbackRate || 1)) * 1000 + 1000);
    };
    try {
      a.src = src;
      if (rate) ttsApplyRate();
      else a.playbackRate = 1;
      a.play()?.catch((e) => finish(errName(e)));
    } catch (e) {
      finish(errName(e));
    }
  });
}

/** 기기 목소리로 한마디 */
function speakDevice(text: string): Promise<string | null> {
  return new Promise((done) => {
    if (typeof speechSynthesis === 'undefined') return done('기기 목소리 없음');
    const t = setTimeout(() => done(null), 4000);
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'ko-KR';
      const fv = femaleVoice();
      if (fv) u.voice = fv;
      u.rate = 1.1;
      u.onend = () => {
        clearTimeout(t);
        done(null);
      };
      u.onerror = (e) => {
        clearTimeout(t);
        done('기기 목소리 ' + (e.error || '오류'));
      };
      speechSynthesis.cancel();
      speechSynthesis.speak(u);
    } catch (e) {
      clearTimeout(t);
      done(errName(e));
    }
  });
}

/** 팝업 없이 짧은 말 한마디 ("네, 말씀하세요"). AI 목소리(미리 받아 둠)로, 못 하면 기기 목소리. 끝까지 말한 뒤 돌아온다 */
export async function playShort(text: string): Promise<SoundReport> {
  ttsUnlock();
  const f0 = performance.now();
  let b = '';
  let err = '';
  try {
    b = await Promise.race([ttsGet([text], ttsVoice()), new Promise<string>((r) => setTimeout(() => r(''), 1500))]);
    if (!b) err = 'AI 목소리 늦음';
  } catch (e) {
    err = 'AI 목소리 ' + errName(e);
  }
  const fetchMs = Math.round(performance.now() - f0);
  if (b && TTSA) {
    TTSA.onended = TTSA.onerror = TTSA.ontimeupdate = null;
    const e = await playEl(TTSA, ttsUri(b));
    if (!e) return (LAST = { ok: true, how: 'ai', fetchMs });
    err = 'AI 목소리 재생: ' + e;
  }
  const e2 = await speakDevice(text);
  if (!e2) return (LAST = { ok: true, how: 'device', err: err || undefined, fetchMs });
  return (LAST = { ok: false, how: 'none', err: [err, e2].filter(Boolean).join(' · '), fetchMs });
}/** 다 읽은 팝업만 닫는다 (그 사이 새로 읽기 시작했으면 그대로) */
export function closeSpeakIfDone() {
  if (VP.parts.length && VP.done) stopSpeak();
}
/** 아이폰: 누른 순간에 소리를 풀어 둔다 (호출 켜기 · 🎙 버튼에서 부름) */
export const unlockAudio = () => ttsUnlock();

export function stopSpeak() {
  TTSN++;
  VP.parts = [];
  VP.idx = -1;
  try {
    if (TTSA) {
      TTSA.onended = TTSA.onerror = TTSA.ontimeupdate = null;
      TTSA.pause();
    }
  } catch {}
  try {
    if (typeof speechSynthesis !== 'undefined' && (speechSynthesis.speaking || speechSynthesis.pending)) speechSynthesis.cancel();
  } catch {}
  emit();
}

function vpJump(k: number) {
  if (!VP.parts.length) return;
  ttsUnlock();
  try {
    TTSA?.pause();
  } catch {}
  try {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  } catch {}
  TTSN++;
  VP.my = TTSN;
  vpPlay(k);
}
/** 휴대폰이 소리를 빼앗아 끊긴 읽기를 그 자리부터 다시 (wake.tsx bargeIn) */
export function readingResume() {
  if (!VP.parts.length || VP.done) return;
  if (VP.paused) return vpToggle();
  if (VP.mode === 'group' && TTSA && TTSA.paused && !TTSA.ended) {
    TTSA.play()?.catch(() => {});
    emit();
  }
}
function vpToggle() {
  if (VP.paused) {
    VP.paused = false;
    if (VP.mode === 'group' && TTSA && TTSA.src === VP.src && !TTSA.ended && !VP.waiting) {
      TTSA.play()?.catch(() => {});
      emit();
    } else vpJump(VP.idx);
    return;
  }
  VP.paused = true;
  try {
    TTSA?.pause();
  } catch {}
  try {
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  } catch {}
  emit();
}
function vpSpeed() {
  const L = [1, 1.1, 1.2, 1.3];
  const nx = L[(L.indexOf(ttsRate()) + 1) % L.length] || 1;
  try {
    localStorage.setItem('kk.ttsRate', JSON.stringify(nx));
  } catch {}
  ttsApplyRate();
  emit();
}

// ───────── 자막 팝업
function vpIcon0(s: string) {
  return /^메뉴 TOP5/.test(s)
    ? '🏆'
    : /^매출 구성/.test(s)
      ? '🧾'
      : /^안성시 축제/.test(s)
        ? '🎪'
        : /안녕|좋은 아침/.test(s)
          ? '👋'
          : /^쭈꾸미 소식|^외식 트렌드|^뉴스/.test(s)
            ? '📰'
            : /^SNS/.test(s)
              ? '📱'
              : /해드릴까요/.test(s)
                ? '📅'
                : /담았|장바구니/.test(s)
                  ? '🛒'
                  : /접수됐|접수되었/.test(s)
                    ? '✅'
                    : /떨어|감소|줄었|하락|부진/.test(s)
                      ? '📉'
                      : /로열티|청구|납부/.test(s)
                        ? '💰'
                        : /발주|배송/.test(s)
                          ? '🚚'
                          : /계약|서명/.test(s)
                            ? '📝'
                            : /순위|최고|1등/.test(s)
                              ? '🏆'
                              : /매출|늘었|증가|평균|합계/.test(s)
                                ? '📈'
                                : /업무|말해주세요|음성/.test(s)
                                  ? '🎤'
                                  : /리뷰/.test(s)
                                    ? '⭐'
                                    : '';
}
function vpIcon(s: string, k: number) {
  const own = /^\s*(-|\d+\.)\s/.test(s) ? '' : vpIcon0(s);
  if (own) return own;
  for (let j = k - 1; j >= 0; j--) {
    const p = VP.parts[j];
    if (!/^\s*(-|\d+\.)\s/.test(p)) {
      const ic = vpIcon0(p);
      if (ic) return ic;
      break;
    }
  }
  return vpIcon0(VP.title) || '💬';
}
function vpCat(s: string) {
  const m = String(s || '').match(/^([^:：]{1,8})[:：]\s*/);
  return m ? { cat: m[1].trim(), body: String(s).slice(m[0].length) } : { cat: '', body: String(s || '') };
}
function vpKey(s: string) {
  const t = String(s || '')
    .replace(/\d+월\s*\d+일/g, '')
    .replace(/^\s*\d+\.\s/, '');
  const R = [/(\d+억\s*)?[\d,]+(\.\d+)?만\s*원?|\d+억\s*원?/, /[+-]?\d[\d,]*(\.\d+)?\s*(퍼센트|%)/, /\d[\d,]*\s*(건|곳|개|명)/];
  for (const re of R) {
    const m = t.match(re);
    if (m) return m[0].replace(/\s*퍼센트/, '%').trim();
  }
  return '';
}
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const vpHi = (s: string) => esc(s).replace(/([+-]?\d[\d,]*(?:\.\d+)?\s*(?:억\s*)?(?:[\d,]+\s*)?(?:만\s*원|만|원|건|곳|개|명|%|퍼센트))/g, '<b>$1</b>');

const IcPrev = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M6 5h2v14H6zM20 5v14L9 12z" />
  </svg>
);
const IcNext = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
    <path d="M16 5h2v14h-2zM4 5v14l11-7z" />
  </svg>
);

/** 화면 오른쪽 아래(모바일은 아래) 읽어주기 팝업. 콘솔 레이아웃에 한 번 둔다 */
export function VoicePlayer() {
  useVoice();
  const listRef = useRef<HTMLDivElement>(null);
  const P = VP.parts,
    i = Math.max(0, VP.idx);
  useEffect(() => {
    listRef.current?.querySelector('.vp-line.on')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [i]);
  useEffect(() => stopSpeak, []);
  if (!P.length || VP.inline) return null;

  const cur = P[i] || '';
  const c0 = vpCat(cur);
  const key = vpKey(c0.body);
  const st = VP.loading ? '목소리 준비 중…' : VP.waiting ? '다음 부분 준비 중…' : VP.done ? '다 읽었어요' : VP.paused ? '일시정지' : `${i + 1} / ${P.length}`;

  return (
    <div className="vpop">
      <div className="vp-card">
        <div className="vp-head">
          <span className="vp-av">
            <div className="kcube mini">
              <div className="kc">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <i key={n} className={'f' + n} />
                ))}
              </div>
            </div>
          </span>
          <div className="grow" style={{ minWidth: 0 }}>
            <b>{VP.title || 'AI 비서'}</b>
            <div className="vp-sub">
              <span className={'vp-live' + (VP.done || VP.paused || VP.loading ? '' : ' on')}>
                <i />
                <i />
                <i />
                <i />
              </span>
              {st}
              {VP.voiceName ? <span className="vp-vc">{VP.voiceName}</span> : null}
            </div>
          </div>
          <button className="vp-x" onClick={stopSpeak} aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="vp-seg">
          {P.map((_, k) => (
            <i key={k} className={VP.done || k < i ? 'd' : k === i && !VP.loading ? 'c' : ''}>
              {k === i && !VP.done ? <b id="vpseg" /> : null}
            </i>
          ))}
        </div>
        {VP.loading ? (
          <div className="vp-now ld">
            <div className="vp-wave">
              {Array.from({ length: 9 }, (_, n) => (
                <i key={n} />
              ))}
            </div>
            <div>
              <div className="vp-txt">깍두기가 목소리를 준비하고 있어요</div>
              <div className="vp-s2">잠시만요, 대표님</div>
            </div>
          </div>
        ) : (
          <div className="vp-now">
            <div className="vp-ico">{vpIcon(cur, i)}</div>
            <div className="grow" style={{ minWidth: 0 }}>
              {c0.cat ? <span className="vp-chip">{c0.cat}</span> : null}
              {key ? <div className="vp-key">{key}</div> : null}
              <div className="vp-txt">{c0.body}</div>
            </div>
          </div>
        )}
        <div className="vp-list" ref={listRef}>
          {P.map((s, k) => {
            const c = vpCat(s);
            return (
              <div key={k} className={'vp-line ' + (k === i && !VP.done && !VP.loading ? 'on' : k < i || VP.done ? 'past' : '')} onClick={() => vpJump(k)}>
                <span className="vp-li">{vpIcon(s, k)}</span>
                <span className="grow">
                  {c.cat ? <em>{c.cat}</em> : null}
                  <span dangerouslySetInnerHTML={{ __html: vpHi(c.body) }} />
                </span>
              </div>
            );
          })}
        </div>
        <div className="vp-ctl">
          {VP.done ? (
            <>
              <button className="btn pri" onClick={() => vpJump(0)}>
                ↺ 다시 듣기
              </button>
              <button className="btn ghost" onClick={stopSpeak}>
                닫기
              </button>
            </>
          ) : (
            <>
              <button className="vp-rb" onClick={() => vpJump(Math.max(0, VP.idx - 1))} aria-label="이전" disabled={VP.loading}>
                <IcPrev />
              </button>
              <button className="vp-play" onClick={vpToggle} aria-label="재생/일시정지" disabled={VP.loading}>
                {VP.loading ? (
                  <span className="vp-spin" />
                ) : VP.paused ? (
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                    <path d="M7 4v16l13-8z" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                    <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                  </svg>
                )}
              </button>
              <button className="vp-rb" onClick={() => vpJump(Math.min(VP.parts.length - 1, VP.idx + 1))} aria-label="다음" disabled={VP.loading}>
                <IcNext />
              </button>
              <span className="grow" />
              <button className="vp-sp" onClick={vpSpeed} title="읽기 속도">
                {ttsRate()}×
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
