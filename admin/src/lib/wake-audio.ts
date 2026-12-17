/**
 * 깍두기 호출: 마이크 녹음 (기존 본사앱 micOpen · recordVoice · wavB64).
 * 브라우저 받아쓰기가 없는 곳(아이폰 · 앱 안 · 파이어폭스)에서 말소리가 난 구간만 잘라 16kHz WAV 로 만든다.
 */

type Mic = { ctx: AudioContext; stream: MediaStream; src: MediaStreamAudioSourceNode; proc: ScriptProcessorNode };
let MIC: Mic | null = null;
let onBuf: ((f: Float32Array, rate: number) => void) | null = null;
let cancelRec: (() => void) | null = null;

type AC = typeof AudioContext;
const ACtor = (): AC | undefined =>
  typeof window === 'undefined' ? undefined : window.AudioContext || (window as unknown as { webkitAudioContext?: AC }).webkitAudioContext;

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && !!ACtor();

/** 앱(아이폰 · 안드로이드) 웹뷰 안인지 */
export const inApp = () => typeof navigator !== 'undefined' && /AnseongKkakdugi\//.test(navigator.userAgent);
export const isIOS = () =>
  typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

type SRCtor = new () => SpeechRecognitionLike;
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
/** 브라우저 받아쓰기 (크롬 · 엣지 · 안드로이드 크롬). 아이폰 · 앱 안에서는 끊기고 막혀서 녹음 + 서버 받아쓰기를 쓴다 */
export function speechRec(): SRCtor | null {
  if (typeof window === 'undefined' || inApp() || isIOS()) return null;
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/**
 * 앱 안: 휴대폰 자체 음성 인식(app-bridge 9번 window.KKSpeechRecognition). 서버 받아쓰기 대신 명령 · 받아쓰기에 쓴다(무료 · 횟수 제한 없음).
 * 예전 앱 버전에는 없고, 이 휴대폰에서 못 쓰면(appRecFail) 녹음 + 서버 받아쓰기로 돌아간다
 */
let APP_REC_FAIL = false;
export function appRec(): SRCtor | null {
  if (typeof window === 'undefined' || !inApp() || APP_REC_FAIL) return null;
  return (window as unknown as { KKSpeechRecognition?: SRCtor }).KKSpeechRecognition ?? null;
}
export const appRecFail = () => {
  APP_REC_FAIL = true;
};

export const micReady = () => !!MIC && MIC.ctx.state === 'running' && MIC.stream.getAudioTracks().some((t) => t.readyState === 'live');

/**
 * 아이폰: 오디오 처리(AudioContext)는 누른 그 순간에 만들거나 깨워야 돈다. 마이크 권한을 기다린 뒤에 만들면
 * 멈춘 채로 남아 소리가 하나도 안 들어온다. 그래서 먼저 만들고, 그래도 멈춰 있으면 다음 터치 때 깨운다.
 */
let PRE: AudioContext | null = null;
let stallCb: ((stalled: boolean) => void) | null = null;
/** 오디오 처리가 멈춰 있어 한 번 눌러야 할 때 알려 준다 */
export const onMicStall = (f: ((stalled: boolean) => void) | null) => {
  stallCb = f;
};
export const micStalled = () => !!MIC && MIC.ctx.state !== 'running';
const WAITING = new WeakSet<AudioContext>();
function wakeOnTouch(ctx: AudioContext) {
  stallCb?.(true);
  if (WAITING.has(ctx)) return;
  WAITING.add(ctx);
  const go = () => {
    void ctx.resume().then(() => {
      if (ctx.state === 'running') {
        document.removeEventListener('touchend', go, true);
        document.removeEventListener('click', go, true);
        WAITING.delete(ctx);
        stallCb?.(false);
      }
    });
  };
  document.addEventListener('touchend', go, true);
  document.addEventListener('click', go, true);
}
/** 누른 순간에 불러 둔다 (깍두기 대기 켜기 · 🎙 버튼 · 첫 터치) */
export function micPrime() {
  const C = ACtor();
  if (!C) return;
  try {
    const c = MIC?.ctx ?? PRE ?? (PRE = new C());
    if (c.state !== 'running') void c.resume().catch(() => {});
  } catch {}
}

/**
 * 아이폰 앱: 웹 마이크(getUserMedia)를 앱 마이크 허용보다 먼저 열면 iOS 가 'hq.anseongkkakdugi.com 에서 마이크를 사용하도록
 * 허용하겠습니까?'처럼 사이트 주소로 따로 묻는다 (깍두기 호출 토글). 앱 마이크 허용(“'안성깍두기 본사'이(가) 마이크에…”)을
 * 먼저 받아 두면 그 뒤 웹 마이크는 묻지 않고 열린다. 그래서 앱에 먼저 묻고, 거절 상태면 막힌 것으로 던진다(→ 설정 안내).
 * 앱이 아니거나 권한 다리가 없는 예전 앱이면 그냥 지나간다.
 */
type PermW = { kkPerm?: (a: string, n?: string) => void };
type PermItems = Record<string, string> | null;
function permOnce(send: () => void, ok: (m?: string) => boolean, timeout: number): Promise<string | undefined> {
  return new Promise((done) => {
    const on = (e: Event) => {
      const m = ((e as CustomEvent<{ items?: PermItems }>).detail?.items ?? {})?.mic;
      if (!ok(m)) return;
      clearTimeout(t);
      window.removeEventListener('kk-perm', on);
      done(m);
    };
    const t = setTimeout(() => {
      window.removeEventListener('kk-perm', on);
      done(undefined);
    }, timeout);
    window.addEventListener('kk-perm', on);
    send();
  });
}
async function appMicFirst() {
  const w = window as unknown as PermW;
  if (!inApp() || !isIOS() || !w.kkPerm) return;
  const st = await permOnce(() => w.kkPerm!('get'), () => true, 1500);
  if (!st || st === 'granted') return;
  const r = st === 'ask' ? await permOnce(() => w.kkPerm!('request', 'mic'), (m) => !!m && m !== 'ask', 60000) : st;
  if (r && r !== 'granted') {
    const e = new Error('마이크 권한이 꺼져 있어요');
    e.name = 'NotAllowedError';
    throw e;
  }
}

export async function micOpen() {
  if (micReady()) return;
  // 오디오 처리만 멈춘 것이면 마이크는 그대로 두고 깨우기만
  if (MIC && MIC.stream.getAudioTracks().some((t) => t.readyState === 'live')) {
    await MIC.ctx.resume().catch(() => {});
    if (MIC.ctx.state !== 'running') wakeOnTouch(MIC.ctx);
    return;
  }
  micClose();
  const C = ACtor();
  if (!C) throw new Error('이 브라우저는 녹음을 못 해요');
  // 마이크 권한을 기다리기 전에 (누른 순간 안에) 만든다
  const ctx = PRE && PRE.state !== 'closed' ? PRE : new C();
  PRE = null;
  if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  let stream: MediaStream;
  try {
    await appMicFirst();
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    PRE = ctx;
    throw e;
  }
  if (ctx.state !== 'running') await ctx.resume().catch(() => {});
  if (ctx.state !== 'running') wakeOnTouch(ctx);
  const src = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  proc.onaudioprocess = (e) => onBuf?.(new Float32Array(e.inputBuffer.getChannelData(0)), ctx.sampleRate);
  src.connect(proc);
  // 소리는 내보내지 않는다 (연결해 둬야 onaudioprocess 가 돈다)
  const mute = ctx.createGain();
  mute.gain.value = 0;
  proc.connect(mute);
  mute.connect(ctx.destination);
  MIC = { ctx, stream, src, proc };
}

export function micClose() {
  stopRecord();
  if (!MIC) return;
  try {
    MIC.proc.disconnect();
    MIC.src.disconnect();
  } catch {}
  MIC.stream.getTracks().forEach((t) => t.stop());
  // 오디오 처리는 닫지 않고 남겨 다음에 그대로 쓴다 (아이폰은 누르지 않고 새로 만들면 멈춘 채로 생긴다)
  if (MIC.ctx.state !== 'closed') {
    if (PRE && PRE !== MIC.ctx) void PRE.close().catch(() => {});
    PRE = MIC.ctx;
  }
  MIC = null;
}

/** 녹음 중이면 멈춘다 (기다리던 쪽은 null 을 받는다) */
export function stopRecord() {
  const c = cancelRec;
  cancelRec = null;
  c?.();
}

function down16k(chunks: Float32Array[], rate: number) {
  const n = chunks.reduce((a, c) => a + c.length, 0);
  const all = new Float32Array(n);
  let o = 0;
  for (const c of chunks) {
    all.set(c, o);
    o += c.length;
  }
  if (rate === 16000) return all;
  const r = rate / 16000;
  const out = new Float32Array(Math.floor(n / r));
  for (let i = 0; i < out.length; i++) {
    // 구간 평균 (간단한 저역 통과)
    const a = Math.floor(i * r),
      b = Math.min(n, Math.floor((i + 1) * r));
    let s = 0;
    for (let k = a; k < b; k++) s += all[k];
    out[i] = s / Math.max(1, b - a);
  }
  return out;
}

export type RecOpts = {
  /** 말이 끝났다고 볼 조용한 시간(ms) */
  end: number;
  /** 말 최대 길이(ms) */
  maxSpeech: number;
  /** 말이 시작되기를 기다리는 시간(ms). 넘으면 null */
  waitStart: number;
  onSpeech?: () => void;
  onLevel?: (v: number) => void;
};

/** 말소리 한 덩어리를 녹음해 16kHz 로 돌려준다. 말이 없거나 멈추면 null */
export async function recordVoice(o: RecOpts): Promise<Float32Array | null> {
  await micOpen();
  stopRecord();
  return new Promise((res) => {
    const pre: Float32Array[] = [];
    const buf: Float32Array[] = [];
    let rate = MIC!.ctx.sampleRate;
    let floor = 0.006;
    let loud = 0;
    let started = 0;
    let lastVoice = 0;
    const t0 = performance.now();
    // 소리가 전혀 안 들어와도(오디오 처리 멈춤) 기다리다 끝낸다
    let got = false;
    const dead = setTimeout(() => {
      if (!got && onBuf) finish(null);
    }, o.waitStart + 1500);
    const finish = (v: Float32Array | null) => {
      clearTimeout(dead);
      onBuf = null;
      cancelRec = null;
      res(v);
    };
    cancelRec = () => {
      clearTimeout(dead);
      onBuf = null;
      res(null);
    };
    onBuf = (f, r) => {
      got = true;
      rate = r;
      let s = 0;
      for (let i = 0; i < f.length; i++) s += f[i] * f[i];
      const rms = Math.sqrt(s / f.length);
      const now = performance.now();
      o.onLevel?.(Math.min(1, rms * 12));
      if (!started) {
        // 주변 소음에 맞춰 문턱을 바꾼다
        floor = floor * 0.95 + Math.min(rms, 0.05) * 0.05;
        const thr = Math.max(0.012, floor * 3);
        pre.push(f);
        if (pre.length > 4) pre.shift(); // 말 앞부분 0.3초 남기기
        loud = rms > thr ? loud + 1 : 0;
        if (loud >= 2) {
          started = now;
          lastVoice = now;
          buf.push(...pre);
          o.onSpeech?.();
        } else if (now - t0 > o.waitStart) finish(null);
        return;
      }
      buf.push(f);
      if (rms > Math.max(0.01, floor * 2.2)) lastVoice = now;
      if (now - lastVoice > o.end || now - started > o.maxSpeech) finish(down16k(buf, rate));
    };
  });
}

/** 16kHz Float32 → WAV base64 */
export function wavB64(pcm: Float32Array) {
  const b = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(b);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length * 2, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  w(36, 'data');
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  const u = new Uint8Array(b);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
