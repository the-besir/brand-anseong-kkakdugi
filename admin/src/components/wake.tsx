'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ChatItem } from '@the-besir/shared';
import { askDevicePerm, getDevicePerms, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';
import { learn, loadTpl, score, threshold } from '@/lib/kws';
import { openWakeSetup, WakeSetupHint, WakeSetupSheet } from './wake-setup';
import { cer, deviceTag } from '@/lib/voice-metrics';
import {
  closeSpeakIfDone,
  playChime,
  playShort,
  prefetchShort,
  speaking,
  speakWait,
  speechLines,
  readingHalted,
  readingResume,
  setPlayFailQuiet,
  stopSpeak,
  unlockAudio,
  useVoice,
} from '@/app/(console)/_dash/voice';
import {
  canRecord,
  inApp,
  isIOS,
  micClose,
  micOpen,
  micPrime,
  onMicStall,
  recordVoice,
  speechRec,
  appRec,
  appRecFail,
  stopRecord,
  wavB64,
  type SpeechRecognitionLike,
} from '@/lib/wake-audio';
import {
  asksBack,
  isAgain,
  isCallOnly,
  isClose,
  isNo,
  isYes,
  sayText,
  smallTalk,
  stripWake,
  sttJunk,
  voiceFix,
  wakeMatch,
  type VoiceFix,
} from '@/lib/wake-rules';

/**
 * 깍두기 호출 (기존 본사앱 wakeStart · wakeLoop · onWake · wkListen · wkRun).
 * "깍두기야" 하고 부르면 큐브 화면이 뜨고 효과음 · "네, 말씀하세요" → 명령을 듣고 → AI 비서(/ai/chat)에 보내 → 대답을 읽어 준다.
 * 발주 · 일정처럼 승인이 필요한 일은 "네" · "아니"로 바로 실행 · 취소한다.
 * - 크롬 · 엣지 · 안드로이드 크롬: 브라우저 받아쓰기로 계속 듣는다(무료).
 * - 앱 안: "깍두기야"는 말소리 구간을 녹음해 내 목소리 견본(lib/kws)과 휴대폰 안에서 비교하고,
 *   그다음 명령 · 받아쓰기는 휴대폰 자체 음성 인식(app-bridge 9번 KKSpeechRecognition, 무료)으로 받아 적는다.
 * - 아이폰 사파리 · 파이어폭스 · 예전 앱 버전: 말소리 구간만 녹음해 서버 받아쓰기(/ai/stt, Gemini)로 글을 만든다.
 * 켜고 끄기는 이 기기에 기억한다(kk.wake). 마이크 권한이 이미 있으면 다음에 열 때 바로 듣는다.
 */

type Stage = '' | 'hello' | 'listen' | 'follow' | 'think' | 'idle' | 'say' | 'paused';
const PREF = 'kk.wake';
/** 불렀을 때 첫 대답 */
const GREET = '네, 말씀하세요';
const MISS = '잘 못 들었어요. 한 번만 더 말씀해 주세요.';
/** 켜 두었는지. 앱에서는 한 번도 끈 적이 없으면 켜진 것으로 본다 */
/** 앱: 마이크를 연 적이 있음(예전 앱 버전은 권한 상태를 몰라 이것으로) · 열 때 한 번 물어봤음 */
const MIC_OK = 'kk.micOk';
const MIC_ASKED = 'kk.micAsked';
const prefOn = () => {
  const v = localStorage.getItem(PREF);
  return v === '1' || (v === null && inApp());
};
/** 답이 이보다 오래 안 오면 포기한다 (맥미니 AI 대기열을 기다릴 수 있어 넉넉히) */
const ANSWER_WAIT = 120_000;
/** 대답을 읽고 나서 다음 질문을 이만큼 기다린다 (부르지 않고 바로 이어서 묻기). 말이 없으면 닫는다 */
const CONV_WAIT = 60_000;
/** 읽는 중에 "깍두기야" (읽어 주는 소리의 '깍두기'와 헷갈리지 않게 '야'까지) */
const BARGE_RE = /(깍|깎|각|까|꺽)\s?(두|뚜|뚝|투)\s?기\s?(야|아)/;
/**
 * 읽는 중 "깍두기야" 알아보기 (대답 소리에 섞여 앞 · 뒤가 잘리거나 비슷한 글자로 적혀도):
 * 깍두기야 · 까뚜기야 · 각두기여 같은 것(STRONG), 또 '두기야' · '깍두기'처럼 한쪽만 들린 것(WEAK).
 * 대답에도 '깍두기'가 나오므로(안성깍두기 등) 들린 말에 대답보다 더 많이 나올 때만 부른 것으로 본다
 */
const B_STRONG = /(깍|깎|각|까|꺽|깡|칵|갂|꺾)(두|뚜|뚝|투|둑|도|똑)(기|귀|키|이)(야|아|요|여|얌)/g;
const B_TAIL = /(두|뚜|투|둑)(기|귀|키)(야|여|얌)/g;
const B_HEAD = /(깍|깎|각|까|꺽|깡|칵|갂|꺾)(두|뚜|뚝|투|둑|똑)(기|귀|키)/g;
const bCount = (re: RegExp, x: string) => (x.replace(/\s+/g, '').match(re) ?? []).length;
function bargeHit(heard: string, spoken: string) {
  return [B_STRONG, B_TAIL, B_HEAD].some((re) => bCount(re, heard) > bCount(re, spoken));
}

const WK = {
  on: false,
  /** 비서를 눌러 마이크로 들은 적이 있음 (앱을 열 때 못 켠 듣기를 닫을 때 켠다) */
  micUsed: false,
  busy: false,
  gen: 0,
  stage: '' as Stage,
  title: '',
  sub: '',
  heard: '',
  /** 받아쓰기가 내 말을 어떤 글로 적었는지 (3D 깍두기 아래에 그대로 보여 준다). 못 적었으면 saidNote 에 이유 */
  said: '',
  saidNote: '',
  /** 대답을 읽는 동안 '깍두기야' 듣기: 켜졌는지 · 마이크에 들린 말 (화면 아래에 그대로 보여 준다) */
  bargeOn: false,
  bargeTxt: '',
  /** 떠 있는 버튼 옆에 잠깐 보이는 '들은 말' */
  hint: '',
  hear: false,
  /** 아이폰: 마이크는 열었지만 오디오 처리가 멈춰 있어 화면을 한 번 눌러야 함 */
  stalled: false,
  /** 승인 대기 중인 AI 비서 대화 id ("네"면 실행) */
  pending: '',
  lastSay: '',
  miss: 0,
  rec: null as SpeechRecognitionLike | null,
  srFail: false,
  lastStt: 0,
  pgT0: 0,
  /** 말하는 중인 대답 (짧은 말은 한 줄, 긴 말은 읽기 문장들) */
  sayText: '',
  /** AI 비서 대화로 넘어감: 3D 화면 없이 대화 화면에서 대답을 읽는다 (다시 들을 때 3D 화면) */
  inChat: false,
  chatId: '',
  /** 3D 화면이 대화로 빠져나가는 중 */
  leaving: false,
  /** 이어서 묻기: 이 시각까지 말이 없으면 닫는다 (대답을 읽을 때마다 늘어난다) */
  convUntil: 0,
  /** 읽는 중 "깍두기야" 듣기 */
  barge: null as SpeechRecognitionLike | null,
  /** 앱: 마이크가 막혀 허용 버튼 카드를 띄움. ask = 휴대폰이 다시 물을 수 있음, denied = 설정에서만, granted = 앱은 허용인데 음성 인식이 막힘 */
  micNeed: '' as '' | 'ask' | 'denied' | 'granted',
  /** 사람이 비서를 눌러 막힌 것: 허용되면 바로 다시 듣는다 */
  micRetry: false,
  /** 3D 화면에서 [정지]로 멈춘 대답: 멈춘 문장부터 남은 글 (▶ 이어서 듣기) · 대답 전체 (↺ 처음부터) */
  resume: '',
  resumeAll: '',
  stopBtn: false,
};
let router: ReturnType<typeof useRouter> | null = null;

// ───────── 화면 갱신 구독
let ver = 0;
const subs = new Set<() => void>();
const emit = () => {
  ver++;
  subs.forEach((f) => f());
};
export const useWake = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => ver,
    () => 0,
  );

// ───────── 음성 보정 사전 · 최근 인식 기록 (이 기기, 기존 D.settings.voiceFix · D.voiceLog)
export type VoiceLog = { at: string; raw: string; fixed: string };
function lsGet<T>(k: string, def: T): T {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : def;
  } catch {
    return def;
  }
}
export const fixRules = () => lsGet<VoiceFix[]>('kk.voiceFix', []);
export const voiceLog = () => lsGet<VoiceLog[]>('kk.voiceLog', []);
export function setFixRules(r: VoiceFix[]) {
  localStorage.setItem('kk.voiceFix', JSON.stringify(r));
  emit();
}
export function delVoiceLog(at: string) {
  localStorage.setItem(
    'kk.voiceLog',
    JSON.stringify(voiceLog().filter((l) => l.at !== at)),
  );
  emit();
}
// ───────── 서버 기록 (api/v1/ai/voice-log): 모았다가 3초마다 · 20개마다 · 화면을 떠날 때 보낸다
type VoiceEvent = {
  kind:
    | 'barge'
    | 'wake'
    | 'tap'
    | 'cmd'
    | 'dictate'
    | 'empty'
    | 'close'
    | 'again'
    | 'fix'
    | 'test';
  engine?: 'sr' | 'stt';
  raw?: string;
  fixed?: string;
  expected?: string;
  ok?: boolean;
  cer?: number;
  cerFixed?: number;
  ms?: number;
  runId?: string;
  place?: string;
};
const VQ: (VoiceEvent & {
  engine: 'sr' | 'stt';
  device: string;
  at: string;
})[] = [];
let vqT: ReturnType<typeof setTimeout> | undefined;
const cut = (s?: string) => (s == null ? undefined : s.slice(0, 500));
export function logVoice(e: VoiceEvent) {
  VQ.push({
    ...e,
    raw: cut(e.raw),
    fixed: cut(e.fixed),
    expected: cut(e.expected),
    ms: e.ms == null ? undefined : Math.round(e.ms),
    engine: e.engine ?? (srMode() ? 'sr' : 'stt'),
    device: deviceTag(),
    at: new Date().toISOString(),
  });
  clearTimeout(vqT);
  if (VQ.length >= 20) flushVoice();
  else vqT = setTimeout(flushVoice, 3000);
}
export function flushVoice(leaving = false) {
  if (!VQ.length) return;
  const events = VQ.splice(0, 100);
  if (leaving) {
    void fetch('/api/ai/voice-log', {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ events }),
    }).catch(() => {});
    return;
  }
  api('ai/voice-log', { body: { events } }).catch(() => {
    // 못 보냈으면 다음에 다시 (너무 쌓이지 않게)
    if (VQ.length < 200) VQ.unshift(...events);
  });
}
if (typeof window !== 'undefined')
  window.addEventListener('pagehide', () => flushVoice(true));

/** 사람이 '고치기'로 바로잡은 말: 틀린 인식으로 기록 */
export function logFix(heard: string, right: string) {
  logVoice({
    kind: 'fix',
    raw: heard,
    fixed: right,
    expected: right,
    ok: false,
    cer: cer(right, heard),
  });
}

/** 들은 말을 고치고 기록에 남긴다 (이 기기 기록 + 서버) */
function heardFix(raw: string, kind: 'cmd' | 'dictate' = 'cmd', ms?: number) {
  const fixed = voiceFix(raw, fixRules());
  if (raw.trim()) logVoice({ kind, raw: raw.trim(), fixed, ms });
  if (raw.trim()) {
    const L = [
      ...voiceLog(),
      { at: new Date().toISOString(), raw: raw.trim(), fixed },
    ].slice(-60);
    try {
      localStorage.setItem('kk.voiceLog', JSON.stringify(L));
    } catch {}
  }
  return fixed;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const kstHour = () =>
  Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Seoul',
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(new Date()),
  );
const srMode = () => !!speechRec() && !WK.srFail;
export const wakeAvailable = () => !!speechRec() || canRecord();
export const wakeOn = () => WK.on;
/** 대화 화면 위쪽 깍두기 막대가 떠 있음 (AI 비서 화면의 '말하는 중' 막대는 이때 안 띄운다: 한 막대로) */
export const wakeBarOn = () => WK.inChat && !!WK.stage;

/**
 * 질문 기다리기 30초: '네, 말씀하세요' · '듣고 있어요'부터 30초 동안 질문이 없으면 3D 화면만 닫는다
 * ("깍두기야" 듣기는 그대로). 질문을 받으면(think) 멈추고, 대답 뒤 다시 기다릴 때 새로 잰다. '잘 못 들었어요'는 이어서 잰다
 */
const ASK_WAIT = 30_000;
let askT: ReturnType<typeof setTimeout> | undefined;
function askTimer(stage: Stage) {
  if (stage === 'think' || stage === 'paused' || stage === '') {
    clearTimeout(askT);
    askT = undefined;
    return;
  }
  if (askT || !/^(hello|listen|follow)$/.test(stage)) return;
  askT = setTimeout(() => {
    askT = undefined;
    if (/^(hello|listen|follow|idle|say)$/.test(WK.stage) && !WK.inChat) {
      logVoice({ kind: 'empty' });
      end();
    }
  }, ASK_WAIT);
}
function show(stage: Stage, title: string, sub = '', heard = '') {
  if (stage === 'think' && WK.stage !== 'think') WK.pgT0 = performance.now();
  askTimer(stage);
  WK.leaving = false;
  // 대화 화면으로 넘어온 뒤로는 닫을 때까지 대화 화면에서 (위쪽 작은 막대로 듣기 · 생각 · 읽기를 보여 준다)
  Object.assign(WK, { stage, title, sub, heard });
  emit();
}
function hide() {
  askTimer('');
  WK.stage = '';
  WK.leaving = false;
  emit();
}
/** AI 비서 대화 화면에 알린다: 대화 탭으로, 맨 아래로 부드럽게, 읽는 중인 대답 표시 (ai/page.tsx) */
const chatFocus = (id: string | null, speaking = false) =>
  window.dispatchEvent(new CustomEvent('kk-ai-focus', { detail: { id, speaking } }));
/** 3D 깍두기 화면 → AI 비서 대화로: 화면을 옮기고 깍두기가 아래(구슬)로 작아지며 빠져나간다 */
async function toChat(id: string) {
  const my = WK.gen;
  if (WK.inChat) {
    if (location.pathname !== '/ai') router?.push('/ai');
    chatFocus(id);
    return;
  }
  if (location.pathname !== '/ai') router?.push('/ai');
  chatFocus(id);
  WK.leaving = true;
  emit();
  await sleep(480);
  if (my !== WK.gen) return;
  WK.inChat = true;
  hide();
  chatFocus(id);
}
let hintT: ReturnType<typeof setTimeout> | undefined;
function setHint(t: string) {
  if (!WK.on || WK.busy) return;
  WK.hint = t;
  emit();
  clearTimeout(hintT);
  hintT = setTimeout(() => {
    WK.hint = '';
    emit();
  }, 2600);
}
function abortRec() {
  try {
    WK.rec?.abort();
  } catch {}
  WK.rec = null;
  // 읽는 중 '깍두기야' 듣기도 끈다 (켜 둔 채로 소리를 내면 휴대폰이 재생을 막는다)
  try {
    WK.barge?.abort();
  } catch {}
  WK.barge = null;
  stopRecord();
}
/** 홈 화면에 추가한 웹앱(주소창 없음) — 앱(웹뷰)이 아닌 크롬 바로가기 */
const standalone = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(display-mode: standalone)').matches;
const micBlocked = (e: unknown) =>
  /NotAllowed|Permission|denied|not-allowed/i.test(
    String((e as Error)?.name ?? '') + String((e as Error)?.message ?? e),
  );
/**
 * 마이크가 막혔을 때. go: 사람이 누른 때(비서 · 켜기)만 휴대폰 설정을 연다 — 뒤에서 듣다가 막힌 때는 안내만.
 * 앱: 다시 물을 수 있는 상태면 안내만(다음에 비서를 누르면 앱이 다시 묻는다), 휴대폰이 더는 묻지 못하면(거절 고정) 설정의 마이크 화면으로
 */
function micHelp(go = true) {
  if (inApp() && (window as unknown as { kkPerm?: unknown }).kkPerm) {
    // 토스트 대신 버튼 카드: 누르면 휴대폰이 바로 묻거나(ask), 설정의 이 앱 화면을 연다(denied)
    void getDevicePerms().then((p) => {
      const m = p?.mic;
      WK.micNeed = m === 'granted' ? 'granted' : m === 'ask' ? 'ask' : 'denied';
      WK.micRetry = go;
      emit();
    });
    return;
  }
  toast(
    isIOS()
      ? '마이크가 막혀 있어요. 설정 › 깍두기 본사(또는 Safari) › 마이크를 허용해 주세요.'
      : inApp()
        ? '마이크가 막혀 있어요. 휴대폰 설정 › 애플리케이션 › 깍두기 본사 › 권한 › 마이크를 허용해 주세요.'
        : standalone()
          ? '마이크가 막혀 있어요. Chrome › ⋮ › 설정 › 사이트 설정 › 마이크에서 이 사이트를 허용해 주세요.'
          : '마이크가 막혀 있어요. 주소창 왼쪽 아이콘 › 마이크 › 허용으로 바꿔 주세요.',
    5000,
  );
}

async function stt(pcm: Float32Array, mode: 'wake' | 'cmd') {
  try {
    const r = await api<{ text: string }>('ai/stt', {
      body: { audio: wavB64(pcm), mime: 'audio/wav', mode },
    });
    if (mode === 'cmd') {
      WK.said = (r.text || '').trim();
      WK.saidNote = !WK.said ? '아무 글도 안 나왔어요' : sttJunk(r.text) ? '말이 아닌 소리로 보고 버렸어요' : '';
    }
    return sttJunk(r.text) ? '' : r.text.trim();
  } catch (e) {
    if (mode === 'cmd') {
      const m = String((e as Error)?.message || e);
      WK.said = '';
      WK.saidNote = /503|Unavailable|받아쓰기/i.test(m) || m.length > 60 ? '서버 받아쓰기가 안 돼요 (서버 받아쓰기 엔진 없음)' : '서버 받아쓰기 실패: ' + m;
    }
    return '';
  }
}

// ───────── 켜고 끄기
/** quiet: 앱을 열 때 저절로 켜는 것 (안내 말 없이) */
export async function wakeStart(quiet = false) {
  if (!wakeAvailable())
    return toast('이 브라우저에서는 마이크를 쓸 수 없어요.');
  unlockAudio();
  micPrime();
  WK.on = true;
  localStorage.setItem(PREF, '1');
  emit();
  if (!srMode()) {
    try {
      await micOpen();
    } catch (e) {
      WK.on = false;
      emit();
      if (micBlocked(e)) localStorage.removeItem(MIC_OK);
      // 앱을 열 때 저절로 켜다 막힌 것은 조용히 (비서를 누를 때 다시 묻는다)
      if (quiet) return;
      return micBlocked(e)
        ? micHelp()
        : toast('마이크를 열지 못했어요: ' + (e as Error).message);
    }
    localStorage.setItem(MIC_OK, '1');
  }
  if (!quiet) toast('이제 “깍두기야” 하고 부르시면 바로 대답할게요', 3500);
  wakeLoop();
}
export function wakeStop(keepPref = false) {
  WK.on = false;
  WK.gen++;
  if (!keepPref) localStorage.setItem(PREF, '0');
  abortRec();
  if (!WK.busy) micClose();
  emit();
}
export const wakeToggle = () => (WK.on ? wakeStop() : void wakeStart());

// ───────── "깍두기" 기다리기
function wakeLoop() {
  if (!WK.on || WK.busy) return;
  const my = ++WK.gen;
  const again = (ms: number) =>
    setTimeout(() => {
      if (my === WK.gen) wakeLoop();
    }, ms);

  const SR = srMode() ? speechRec() : null;
  if (SR) {
    let r: SpeechRecognitionLike;
    try {
      r = new SR();
    } catch {
      WK.srFail = true;
      return again(300);
    }
    Object.assign(r, {
      lang: 'ko-KR',
      continuous: true,
      interimResults: true,
      maxAlternatives: 3,
    });
    WK.rec = r;
    let fired = false;
    const t0 = Date.now();
    r.onresult = (e) => {
      if (fired || speaking()) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const alts = Array.from(res).map((a) => a.transcript);
        setHint(alts[0]);
        const hit = alts.map((a) => wakeMatch(a)).find(Boolean);
        if (!hit) continue;
        fired = true;
        abortRec();
        logVoice({ kind: 'wake', engine: 'sr', raw: alts[0] });
        void onWake(
          res.isFinal && hit.rest.length >= 2 ? heardFix(hit.rest) : '',
        );
        return;
      }
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed') {
        wakeStop();
        micHelp();
      } else if (
        ['network', 'service-not-allowed', 'language-not-supported'].includes(
          e.error,
        ) &&
        canRecord()
      )
        WK.srFail = true;
    };
    r.onend = () => {
      if (WK.rec === r) WK.rec = null;
      // 바로 끝나기를 되풀이하면 잠깐 쉬었다 다시
      if (!fired && WK.on && !WK.busy && my === WK.gen)
        again(Date.now() - t0 < 1000 ? 1500 : 200);
    };
    try {
      r.start();
    } catch {
      again(800);
    }
    return;
  }

  void (async () => {
    // 읽어 주는 소리를 호출어로 듣지 않게
    if (speaking()) return void again(500);
    let pcm: Float32Array | null = null;
    try {
      pcm = await recordVoice({
        end: 450,
        maxSpeech: 5500,
        waitStart: 15000,
        onSpeech: () => {
          WK.hear = true;
          emit();
        },
      });
    } catch (e) {
      wakeStop(true);
      return micBlocked(e)
        ? micHelp(false)
        : toast('마이크를 열지 못했어요: ' + (e as Error).message);
    } finally {
      WK.hear = false;
      emit();
    }
    if (my !== WK.gen || !WK.on || WK.busy) return;
    const dur = pcm ? pcm.length / 16000 : 0;
    if (!pcm || dur < 0.3 || dur > 5.5 || speaking()) return void again(60);

    // 내 목소리를 등록했으면 휴대폰 안에서 먼저 견본과 비교한다 (lib/kws.ts)
    const tpl = loadTpl();
    const k = tpl ? score(tpl, pcm) : null;
    if (tpl && k) {
      const thr = threshold(tpl);
      const tag = `내 목소리 ${k.s.toFixed(2)} / ${thr.toFixed(2)}`;
      if (k.s <= thr) {
        // 바로 부른 것으로. 뒤에 명령이 이어졌으면 그 부분만 서버로 받아 적는다
        const t0 = performance.now();
        let rest = '';
        if (k.total > k.tplSec + 0.7) {
          const t = await stt(pcm, 'wake');
          rest = wakeMatch(t)?.rest ?? '';
        }
        if (my !== WK.gen || WK.busy) return;
        logVoice({
          kind: 'wake',
          engine: 'stt',
          raw: tag,
          ms: performance.now() - t0,
        });
        return void onWake(rest.length >= 2 ? heardFix(rest) : '');
      }
      // 꽤 다르면 서버로 보내지도 않는다 (모든 말을 보내던 것을 줄인다)
      if (k.s > thr * 2.2) return void again(60);
    }

    if (Date.now() - WK.lastStt > 900) {
      WK.lastStt = Date.now();
      const t0 = performance.now();
      const t = await stt(pcm, 'wake');
      if (t) setHint(t);
      const m = wakeMatch(t);
      if (m && my === WK.gen && !WK.busy) {
        logVoice({
          kind: 'wake',
          engine: 'stt',
          raw: k ? `${t} (${`내 목소리 ${k.s.toFixed(2)}`})` : t,
          ms: performance.now() - t0,
        });
        // 견본과 조금 달랐지만 맞았던 소리는 배워서 다음엔 바로 알아듣는다
        if (k) learn(pcm);
        return void onWake(m.rest.length >= 2 ? heardFix(m.rest) : '');
      }
    }
    again(60);
  })();
}

// ───────── 대화
/** 🎙 버튼 · 떠 있는 버튼: 부르지 않고 바로 말하기 */
/** 마이크 허용 카드의 버튼 */
function micAllow() {
  if (WK.micNeed === 'granted') {
    // 앱 권한은 있는데 휴대폰 음성 인식(구글)이 막힌 것: 설정의 이 앱 화면을 연다
    (window as unknown as { kkPerm: (a: string, n: string) => void }).kkPerm('settings', 'mic');
    return;
  }
  askDevicePerm('mic');
}
/** 휴대폰이 마이크 허용을 알려 오면(묻는 창에서 허용 · 설정에서 켜고 돌아옴) 카드를 닫고, 비서를 누른 거였으면 바로 다시 듣는다 */
function onPermState(e: Event) {
  if (!WK.micNeed) return;
  const mic = (e as CustomEvent<{ items?: { mic?: string } }>).detail?.items?.mic;
  if (mic !== 'granted' || WK.micNeed === 'granted') return;
  const retry = WK.micRetry;
  WK.micNeed = '';
  WK.micRetry = false;
  emit();
  if (retry) wakeNow();
}

export function wakeNow() {
  unlockAudio();
  micPrime();
  if (WK.busy && /listen|hello/.test(WK.stage)) return;
  if (WK.busy) end('orb');
  logVoice({ kind: 'tap' });
  void onWake('');
}

/** 하단바 가운데 구슬 · 홈 질문창 🎙 (기존 orbTap): AI 비서 화면으로 가서 바로 말하기 */
export function orbTap() {
  unlockAudio();
  if (location.pathname !== '/ai') router?.push('/ai');
  setTimeout(wakeNow, 120);
}

/**
 * 한 번 받아 적는다 (고치기 · 기록 없이). 인식률 시험은 force: 'stt' 로 서버 받아쓰기를 고정할 수 있다.
 * ms: 말이 끝난 뒤 글이 나올 때까지
 */
export async function hearOnce(
  o: {
    force?: 'stt';
    onPartial?: (t: string) => void;
    onSpeech?: () => void;
  } = {},
): Promise<{ raw: string; engine: 'sr' | 'stt'; ms: number | null }> {
  unlockAudio();
  if (WK.busy) return { raw: '', engine: 'stt', ms: null };
  abortRec();
  WK.gen++;
  const resume = () => {
    if (WK.on && !WK.busy) setTimeout(wakeLoop, 300);
  };
  // 앱은 휴대폰 자체 음성 인식(서버 받아쓰기 대신)
  const SR = o.force === 'stt' ? null : srMode() ? speechRec() : appRec();
  if (SR && !srMode()) micClose();
  if (SR) {
    const r0 = await new Promise<{ raw: string; ms: number | null }>((res) => {
      let r: SpeechRecognitionLike;
      try {
        r = new SR();
      } catch {
        return res({ raw: '', ms: null });
      }
      Object.assign(r, {
        lang: 'ko-KR',
        continuous: false,
        interimResults: true,
        maxAlternatives: 1,
      });
      WK.rec = r;
      let txt = '';
      let last = 0;
      const guard = setTimeout(() => {
        try {
          r.stop();
        } catch {}
      }, 12000);
      r.onresult = (e) => {
        if (!txt) o.onSpeech?.();
        txt = Array.from(e.results)
          .map((x) => x[0].transcript)
          .join(' ')
          .trim();
        last = performance.now();
        o.onPartial?.(txt);
      };
      r.onerror = (e) => {
        if (e.error === 'not-allowed') micHelp();
        // 앱: 이 휴대폰에서 음성 인식을 못 쓰면 다음부터 녹음 + 서버 받아쓰기로
        else if (
          !srMode() &&
          ['network', 'service-not-allowed', 'language-not-supported'].includes(e.error)
        )
          appRecFail();
      };
      r.onend = () => {
        clearTimeout(guard);
        if (WK.rec === r) WK.rec = null;
        res({ raw: txt, ms: last ? performance.now() - last : null });
      };
      try {
        r.start();
      } catch {
        clearTimeout(guard);
        res({ raw: '', ms: null });
      }
    });
    resume();
    return { ...r0, engine: 'sr' };
  }
  try {
    const pcm = await recordVoice({
      end: 750,
      waitStart: 8000,
      maxSpeech: 20000,
      onSpeech: o.onSpeech,
    });
    if (!pcm) {
      resume();
      return { raw: '', engine: 'stt', ms: null };
    }
    const t0 = performance.now();
    const raw = await stt(pcm, 'cmd');
    resume();
    return { raw, engine: 'stt', ms: performance.now() - t0 };
  } catch (e) {
    if (micBlocked(e)) micHelp();
    resume();
    return { raw: '', engine: 'stt', ms: null };
  }
}

/** 듣는 중인 것을 멈춘다 (시험 건너뛰기 · 멈추기). 기다리던 hearOnce 는 그때까지 들은 말로 끝난다 */
export const cancelHear = () => abortRec();
/** 지금 이 기기의 받아쓰기 방식 */
export const currentEngine = (): 'sr' | 'stt' => (srMode() ? 'sr' : 'stt');
/** 브라우저 받아쓰기를 쓸 수 있는 기기인지 (시험에서 서버 받아쓰기와 비교할 수 있는지) */
export const hasBrowserStt = () => !!speechRec();

/** 입력창 🎙 (기존 voice(where)): 한 번 받아 적어 고친 말을 돌려준다. 말이 없으면 '' */
export async function dictate(
  onPartial?: (t: string) => void,
): Promise<string> {
  const h = await hearOnce({ onPartial });
  if (!h.raw) {
    logVoice({ kind: 'empty', engine: h.engine, expected: 'dictate' });
    return '';
  }
  return heardFix(stripWake(h.raw), 'dictate', h.ms ?? undefined);
}

async function onWake(rest: string) {
  // 읽는 중 · 듣는 중에 다시 부름
  const interrupted = !!(WK.barge || WK.rec) || WK.stage === 'say' || WK.stage === 'paused';
  WK.gen++;
  WK.busy = true;
  WK.pending = '';
  WK.miss = 0;
  abortRec();
  stopSpeak();
  try {
    navigator.vibrate?.(30);
  } catch {}
  show('hello', GREET, rest ? '' : '무엇을 도와드릴까요?', rest);
  const my = WK.gen;
  // 아이폰은 마이크가 열려 있으면 소리가 수화기로 작게 나와서 닫고, 스피커로 바뀔 틈을 둔 뒤 말한다
  if (isIOS()) {
    micClose();
    await new Promise((r) => setTimeout(r, 250));
  }
  // 읽는 중에 다시 불렀으면(음성 인식 · 읽기를 막 끔) 휴대폰이 소리를 다시 낼 수 있게 잠깐 틈을 둔다.
  // 틈 없이 바로 내면 '소리를 못 냈어요'가 나고 한 번 더 불러야 했다
  if (interrupted) {
    await sleep(isIOS() || isAndroid() ? 550 : 150);
    if (!WK.busy || my !== WK.gen) return;
  }
  // 알아들었다는 효과음 → "네, 말씀하세요" (못 냈으면 잠깐 뒤 한 번 더)
  let c = await playChime();
  if (!WK.busy || my !== WK.gen) return;
  if (!c.ok) {
    await sleep(400);
    if (!WK.busy || my !== WK.gen) return;
    c = await playChime();
  }
  let g = await playShort(GREET);
  if (!WK.busy || my !== WK.gen) return;
  if (!g.ok) {
    await sleep(400);
    if (!WK.busy || my !== WK.gen) return;
    g = await playShort(GREET);
  }
  if (!WK.busy || my !== WK.gen) return;
  // 소리를 못 냈으면 화면에 이유를 보여 준다 (음성 설정 › 소리 시험에서 자세히)
  if (!g.ok || !c.ok)
    show(
      'hello',
      GREET,
      `소리를 못 냈어요: ${[!c.ok && '효과음 ' + c.err, !g.ok && g.err].filter(Boolean).join(' · ')}`,
      rest,
    );
  if (!WK.busy || my !== WK.gen) return;
  if (rest) return run(rest);
  listen(false);
}

/** 명령 한 번 듣기 */
function listen(follow: boolean, beep = true) {
  WK.busy = true;
  const my = ++WK.gen;
  WK.said = '';
  WK.saidNote = '';
  show(
    follow ? 'follow' : 'listen',
    '듣고 있어요',
    follow ? '이어서 질문하세요 · 끝내시려면 “고마워”' : '말씀하세요',
  );
  const finish = (raw: string) => {
    if (my !== WK.gen) return;
    if (!raw.trim()) {
      logVoice({ kind: 'empty' });
      if (!WK.said && !WK.saidNote) WK.saidNote = '아무 말도 못 들었어요';
      emit();
    }
    const t = raw.trim() ? heardFix(stripWake(raw)) : '';
    if (t.length >= 2 || isYes(t)) return void run(t);
    if (follow) {
      // 이어서 묻기: 기다리는 시간 안이면 조용히 다시 듣는다
      if (Date.now() < WK.convUntil) return void listen(true);
      show(
        'idle',
        '필요하시면 불러 주세요',
        '“깍두기야” 하고 부르면 다시 대답해요',
      );
      setTimeout(() => my === WK.gen && end(), 1300);
      return;
    }
    if (++WK.miss >= 2) return end();
    void say(MISS, { ask: true });
  };

  // 말할 차례라는 신호음 '삐' 뒤에 듣기 시작 (마이크가 열리기 전에 내야 스피커로 또렷하게 나온다)
  if (beep) {
    void playChime('listen').then(() => my === WK.gen && setTimeout(() => my === WK.gen && go(), 60));
    return;
  }
  go();
  function go() {
  // 앱은 휴대폰 자체 음성 인식으로 명령을 받아 적는다 (서버 받아쓰기 대신). 마이크는 앱이 쓰게 놓아 준다
  const native = !srMode() && !!appRec();
  const SR = srMode() ? speechRec() : appRec();
  if (SR) {
    let r: SpeechRecognitionLike;
    try {
      if (native) micClose();
      r = new SR();
    } catch {
      return finish('');
    }
    Object.assign(r, {
      lang: 'ko-KR',
      continuous: false,
      interimResults: true,
      maxAlternatives: 3,
    });
    WK.rec = r;
    let txt = '';
    let ended = false;
    const guard = setTimeout(
      () => {
        try {
          r.stop();
        } catch {}
      },
      follow ? 8000 : 10000,
    );
    r.onresult = (e) => {
      txt = Array.from(e.results)
        .map((x) => x[0].transcript)
        .join(' ')
        .trim();
      WK.heard = stripWake(txt);
      WK.said = txt;
      WK.saidNote = '';
      emit();
    };
    r.onerror = (e) => {
      if (
        ['network', 'service-not-allowed', 'language-not-supported'].includes(
          e.error,
        ) &&
        canRecord()
      ) {
        // 이 휴대폰에서 음성 인식을 못 쓰면 녹음 + 서버 받아쓰기로
        if (native) appRecFail();
        else WK.srFail = true;
        ended = true;
        clearTimeout(guard);
        WK.rec = null;
        listen(follow, false);
      } else {
        if (native && e.error === 'not-allowed') micHelp();
        const why: Record<string, string> = {
          'no-speech': '말소리가 안 들렸어요',
          'not-allowed': '음성 인식 · 마이크 권한이 꺼져 있어요',
          'audio-capture': '마이크를 못 열었어요',
          aborted: '',
        };
        const w = why[e.error] ?? '음성 인식 오류: ' + e.error;
        if (w && !WK.said) {
          WK.saidNote = w;
          emit();
        }
      }
    };
    r.onend = () => {
      if (ended) return;
      ended = true;
      clearTimeout(guard);
      if (WK.rec === r) WK.rec = null;
      finish(txt);
    };
    try {
      r.start();
    } catch {
      finish('');
    }
    return;
  }

  void (async () => {
    let pcm: Float32Array | null = null;
    let lvT = 0;
    try {
      pcm = await recordVoice({
        end: 750,
        waitStart: follow ? 8000 : 7000,
        maxSpeech: 20000,
        onSpeech: () =>
          my === WK.gen &&
          show(
            WK.stage === 'follow' ? 'follow' : 'listen',
            '듣는 중…',
            '천천히 끝까지 말씀하세요',
          ),
        onLevel: (v) => {
          const n = performance.now();
          if (n - lvT < 70) return;
          lvT = n;
          document.querySelectorAll<HTMLElement>('#wklvl i').forEach((x, k) => {
            x.style.height =
              Math.max(
                6,
                Math.round(
                  6 + v * 28 * (0.55 + 0.45 * Math.abs(Math.sin(n / 120 + k))),
                ),
              ) + 'px';
          });
        },
      });
      WK.micUsed = true;
    } catch (e) {
      if (micBlocked(e)) micHelp();
      return finish('');
    }
    if (my !== WK.gen) return;
    if (!pcm) return finish('');
    show('think', '알아듣는 중…');
    const t = await stt(pcm, 'cmd');
    if (my !== WK.gen) return;
    if (t) {
      WK.heard = stripWake(t);
      emit();
    }
    finish(t);
  })();
  }
}

/** 들은 말 처리: 승인 대답 → 닫기 · 잡담 → AI 비서 */
async function run(text: string) {
  const my = ++WK.gen;
  const t = text.trim();
  // 말을 받았으면 30초 기다리기는 멈춘다 (대답 뒤 다시 기다릴 때 새로 잰다)
  if (t) askTimer('');

  if (WK.pending) {
    const pid = WK.pending;
    WK.pending = '';
    if (isYes(t)) {
      show('think', '진행할게요', '', t);
      try {
        const it = await api<ChatItem>(`ai/chat/${pid}/run`, {
          method: 'POST',
        });
        chatChanged();
        if (my !== WK.gen) return;
        return void say('네, 처리했어요. ' + sayText(it.answer ?? '', 1), {
          end: true,
        });
      } catch (e) {
        if (my !== WK.gen) return;
        return void say('처리하지 못했어요. ' + (e as Error).message);
      }
    }
    if (isNo(t)) {
      await api(`ai/chat/${pid}`, { method: 'DELETE' }).catch(() => {});
      chatChanged();
      if (my !== WK.gen) return;
      return void say(
        '알겠습니다, 진행하지 않을게요. 다른 거 필요하시면 말씀해 주세요.',
      );
    }
    // 다른 말이면 승인 대기는 그대로 두고(승인 대기 탭) 새 말로 처리한다
  }
  if (isClose(t)) {
    logVoice({ kind: 'close', raw: t });
    show('idle', '네, 닫을게요', '필요하시면 다시 불러 주세요', t);
    setTimeout(() => my === WK.gen && end(), 800);
    return;
  }
  if (isAgain(t) && WK.lastSay) {
    logVoice({ kind: 'again', raw: t });
    return void say(WK.lastSay);
  }
  if (isCallOnly(t)) return void say(GREET, { ask: true });
  const st = smallTalk(t, kstHour());
  if (st) return void say(st.say, { end: st.end });

  // AI 비서에 보내고 답을 기다린다
  show('think', '알겠습니다', '확인하고 있어요…', t);
  let it: ChatItem;
  try {
    it = await api<ChatItem>('ai/chat', { body: { text: t } });
    chatChanged();
    if (my !== WK.gen) return;
    // 3D 깍두기 화면은 그대로 두고 대답을 읽어 준다. 대화는 AI 비서 대화에 뒤에서 쌓인다(chatChanged)
    WK.chatId = it.id;
    if (it.status === 'RUNNING') show('think', '답을 쓰고 있어요…', '', t);
    const t0 = Date.now();
    while (it.status === 'RUNNING' && Date.now() - t0 < ANSWER_WAIT) {
      await sleep(1500);
      if (my !== WK.gen) return;
      const list = await api<ChatItem[]>('ai/chat').catch(() => null);
      it = list?.find((x) => x.id === it.id) ?? it;
    }
  } catch (e) {
    if (my !== WK.gen) return;
    return void say('처리하지 못했어요. ' + (e as Error).message);
  }
  if (my !== WK.gen) return;
  chatChanged();
  if (it.status === 'RUNNING')
    return void say(
      '답이 늦어지고 있어요. 조금 뒤 AI 비서 화면에서 확인해 주세요.',
      { end: true },
    );
  if (it.status === 'FAILED')
    return void say('처리하지 못했어요. ' + sayText(it.answer ?? '', 2));
  if (it.status === 'REVIEW') {
    WK.pending = it.id;
    return void say(sayText(it.answer ?? '진행할까요?', 3), { ask: true });
  }
  if (it.link) router?.push(it.link);
  const s = sayText(it.answer ?? '');
  if (!s)
    return void say(
      `‘${t}’라고 들었는데, 제가 잘 모르겠어요. 다른 말로 한 번만 더 말씀해 주세요.`,
      { ask: true },
    );
  WK.miss = 0;
  return void say(s);
}

/** 대답을 읽어 주고, 되묻는 말이면 한 번 더 듣고 아니면 닫는다 */
async function say(text: string, o: { ask?: boolean; end?: boolean; resume?: boolean } = {}) {
  const my = WK.gen;
  WK.stopBtn = false;
  const chat = WK.inChat;
  WK.sayText = text;
  // AI 비서 대화로 넘어왔으면 3D 화면 없이 대화 말풍선을 보며 듣는다.
  // 아니면 깍두기 화면에서: 지금 말하는 문장을 가운데, 한 말은 위 · 할 말은 아래 (가사처럼)
  if (chat) {
    chatFocus(WK.chatId, true);
    show('say', '깍두기가 말하는 중', text.length > 40 && bargeOk() ? '“깍두기야” 하면 멈추고 다시 들어요' : '');
  } else show('say', '', '');
  if (!o.resume && !/^잘 못/.test(text)) WK.lastSay = text;
  // 아이폰은 마이크가 열려 있으면 소리가 수화기로 작게 나와서, 닫고 스피커로 바뀔 틈을 둔 뒤 말한다 (“네, 말씀하세요”와 같게)
  if (isIOS()) {
    micClose();
    await new Promise((r) => setTimeout(r, 250));
    if (my !== WK.gen) return;
  }
  // 대답도 AI 목소리(Google Cloud TTS, 무료 범위)로. 짧은 말(잘 못 들었어요 · 되묻기)은 “네, 말씀하세요”와 같은 길로:
  // 미리 받아 둔 AI 목소리, 재생을 못 하면 기기 목소리, 어떻게든 끝나고 돌아온다. 긴 대답은 읽기 창으로
  let r: 'done' | 'stop' = 'done';
  if (text.length <= 40) {
    const g = await playShort(text);
    if (!g.ok && my === WK.gen) {
      if (chat) toast(`소리를 못 냈어요: ${g.err || ''}`, 3500);
      else show('hello', text, `소리를 못 냈어요: ${g.err || ''}`);
    }
  } else {
    // 긴 대답: 읽는 동안 "깍두기야" 하면 멈추고 다시 듣는다
    const stopBarge = bargeIn(my, text);
    r = await speakWait(text, '깍두기', { inline: true });
    stopBarge();
  }
  if (chat) chatFocus(null);
  if (my !== WK.gen) return;
  // 3D 화면의 [정지]: 닫지 않고 멈춘 채로 둔다 (▶ 이어서 듣기 · ↺ 처음부터 · 닫기)
  if (r === 'stop' && !chat && WK.stopBtn) {
    WK.stopBtn = false;
    show('paused', '멈췄어요', '다시 들으시려면 ▶ 이어서 듣기를 눌러 주세요');
    return;
  }
  // 그 밖의 정지: 대화 화면에서는 읽기만 멈추고 다음 질문을 듣는다, 3D 화면에서는 닫는다
  if (r === 'stop' && !chat) return end();
  // 대답을 다 읽어도 끄지 않고 그대로 다음 질문을 기다린다 (CONV_WAIT 동안 말이 없으면 닫는다).
  // 끝인사(고마워 등 end)만 닫는다
  if (!o.end) {
    WK.convUntil = Date.now() + CONV_WAIT;
    setTimeout(() => my === WK.gen && listen(true), 450);
    return;
  }
  end();
  setTimeout(closeSpeakIfDone, 1800);
}

/** 3D 화면 [정지]: 지금 읽는 문장부터 남은 글을 기억하고 멈춘다 */
function sayPause() {
  const L = speechLines();
  if (!L.parts.length || L.done) return;
  WK.resume = L.parts.slice(Math.max(0, L.idx)).join(' ');
  WK.resumeAll = L.parts.join(' ');
  WK.stopBtn = true;
  stopSpeak();
}
/** ▶ 이어서 듣기 (all: ↺ 처음부터) */
function sayResume(all = false) {
  const t = all ? WK.resumeAll : WK.resume;
  if (!t) return;
  unlockAudio();
  WK.gen++;
  WK.busy = true;
  void say(t, { resume: true });
}

/**
 * 읽는 중에 "깍두기야"를 들을 수 있는지: 아이폰 앱(휴대폰 음성 인식이 스피커를 그대로 둔다) · 음성 인식이 되는 PC 브라우저.
 * 아이폰 사파리는 마이크를 열면 소리가 수화기로 가고, 안드로이드는 음성 인식이 시작될 때 읽던 소리를 멈추게 할 수 있어 아직 안 한다
 */
const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
// 안드로이드도 켠다 (2026-12-18): '깍두기야'는 다시 부르는 것이라 읽던 대답이 멈춰도 된다
const bargeOk = () => (isIOS() && !!appRec()) || (isAndroid() && !!(appRec() || srMode())) || (!isIOS() && srMode());

/**
 * 읽는 중 "깍두기야" 듣기. 들으면 읽기를 멈추고 “네, 말씀하세요” → 다시 듣기 (onWake).
 * 읽어 주는 소리도 마이크에 들어오므로 '깍두기야'까지 들려야 하고, 대답에 '깍두기야'가 있으면 하지 않는다. 멈추는 함수를 돌려준다
 */
function bargeIn(my: number, spoken: string): () => void {
  const SR = !bargeOk() ? null : (appRec() ?? (srMode() ? speechRec() : null));
  WK.bargeTxt = '';
  WK.bargeOn = false;
  if (!SR) {
    WK.bargeTxt = '이 휴대폰은 읽는 중 “깍두기야” 듣기를 못 해요';
    emit();
    return () => {};
  }
  let last = '';
  let shownT = 0;
  let stopped = false;
  let r: SpeechRecognitionLike | null = null;
  const start = () => {
    if (stopped || my !== WK.gen) return;
    try {
      r = new SR();
    } catch {
      return;
    }
    Object.assign(r, { lang: 'ko-KR', continuous: true, interimResults: true, maxAlternatives: 3 });
    WK.barge = r;
    WK.bargeOn = true;
    emit();
    const t0 = Date.now();
    r.onresult = (e) => {
      if (stopped || my !== WK.gen) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const alts = Array.from(e.results[i]).map((a) => a.transcript);
        // 들린 말을 화면에 (0.3초에 한 번)
        last = alts[0] ?? last;
        const n = Date.now();
        if (n - shownT > 300) {
          shownT = n;
          WK.bargeTxt = last.slice(-40);
          emit();
        }
        if (!alts.some((a) => bargeHit(a, spoken))) continue;
        stopped = true;
        logVoice({ kind: 'wake', engine: 'sr', raw: `읽는 중: ${alts[0]}` });
        try {
          r?.abort();
        } catch {}
        WK.barge = null;
        stopSpeak();
        void onWake('');
        return;
      }
    };
    r.onerror = (e) => {
      if (e.error && e.error !== 'aborted' && e.error !== 'no-speech') {
        WK.bargeTxt = '듣기 오류: ' + e.error;
        emit();
      }
    };
    r.onend = () => {
      if (WK.barge === r) WK.barge = null;
      // 못 알아들은 채 끝난 말: 서버 기록에 남겨 무엇이 들렸는지 본다
      if (last && !stopped) logVoice({ kind: 'barge', engine: 'sr', raw: last.slice(-200) });
      last = '';
      // 말이 끊겨 끝나면 읽는 동안 다시 듣는다 (바로 끝나기를 되풀이하면 잠깐 쉬고)
      if (!stopped && my === WK.gen) setTimeout(start, Date.now() - t0 < 1000 ? 1200 : 150);
    };
    try {
      r.start();
    } catch {}
  };
  // 읽기 시작 소리와 겹치지 않게 조금 뒤에
  const t = setTimeout(start, 900);
  // 휴대폰에 따라 "깍두기야"를 듣는 음성 인식이 소리를 빼앗아 읽기가 끊기는 일이 있다.
  // 끊긴 채로 0.9초가 지나면 그 자리부터 이어서 읽는다 (다시 부른 것으로 보지 않는다: 아무 말 안 했는데 '네, 말씀하세요'가 나왔다).
  // 정말 "깍두기야"라고 했으면 위 onresult 가 다시 부른다. [정지] 버튼으로 멈춘 것은 그대로 둔다
  setPlayFailQuiet(true);
  let halt = 0;
  const watch = setInterval(() => {
    if (stopped || my !== WK.gen) return;
    if (!readingHalted() || WK.stopBtn) return void (halt = 0);
    if (++halt < 3) return;
    halt = 0;
    readingResume();
  }, 300);
  return () => {
    if (last && !stopped) logVoice({ kind: 'barge', engine: 'sr', raw: last.slice(-200) });
    stopped = true;
    WK.bargeOn = false;
    clearInterval(watch);
    setPlayFailQuiet(false);
    clearTimeout(t);
    try {
      r?.abort();
    } catch {}
    if (WK.barge === r) WK.barge = null;
  };
}

function end(user?: string) {
  // 깍두기 화면이 떠 있다가 닫히면 닫히는 효과음 (🎙 로 다시 부르는 것은 빼고)
  const shown = !!WK.stage && user !== 'orb';
  WK.gen++;
  WK.busy = false;
  WK.pending = '';
  WK.inChat = false;
  WK.convUntil = 0;
  chatFocus(null);
  WK.said = '';
  WK.saidNote = '';
  WK.bargeOn = false;
  WK.bargeTxt = '';
  abortRec();
  hide();
  if (user && user !== 'orb') stopSpeak();
  if (shown) {
    // 아이폰은 마이크가 열려 있으면 소리가 작게 나와서 닫고 낸다
    if (isIOS()) micClose();
    void playChime('close');
  }
  // 효과음이 끝난 뒤 다시 듣는다 (마이크를 열면 효과음이 묻힌다)
  if (WK.on) setTimeout(wakeLoop, shown ? 700 : 300);
  else {
    micClose();
    // 앱: 열 때 마이크가 허용 안 돼 듣기를 못 켰다가, 비서를 눌러 허용했으면 이제 “깍두기야” 듣기를 켠다
    if (inApp() && prefOn() && WK.micUsed) setTimeout(() => !WK.on && void wakeStart(true), shown ? 700 : 300);
  }
}

/** AI 비서 화면이 열려 있으면 다시 읽게 */
const chatChanged = () => window.dispatchEvent(new Event('kk-ai-chat'));

// ───────── 화면
const Cube = ({ cls = '' }: { cls?: string }) => (
  <div className={`kcube ${cls}`}>
    <div className="kc">
      {[1, 2, 3, 4, 5, 6].map((n) => (
        <i key={n} className={'f' + n} />
      ))}
    </div>
  </div>
);

/** 위쪽 막대의 '말하는 중': 지금 읽는 문장 + 정지 (AI 비서 화면 입력창 위 막대와 합침) */
function SayLine() {
  useVoice();
  const L = speechLines();
  const reading = !!L.parts.length && !L.done;
  const now = !reading ? WK.sayText : L.loading ? '목소리를 준비하고 있어요' : (L.parts[Math.max(0, L.idx)] ?? '').replace(/\*\*/g, '');
  return (
    <>
      <div className="wkbar-t">
        <b>깍두기가 말하는 중</b>
        <span>{now}</span>
        {reading && WK.sub && <span className="wkbar-tip">{WK.sub}</span>}
      </div>
      {reading && (
        <button className="wkbar-x" onClick={stopSpeak} aria-label="말하기 멈추기">
          정지
        </button>
      )}
    </>
  );
}

/** 3D 화면 읽기 단추: 읽는 중 ⏸ 정지, 멈추면 ▶ 이어서 듣기 · ↺ 처음부터 */
function SayCtl({ paused }: { paused: boolean }) {
  useVoice();
  const L = speechLines();
  if (paused)
    return (
      <div className="wk-ctl">
        <button className="on" onClick={() => sayResume()}>
          ▶ 이어서 듣기
        </button>
        <button onClick={() => sayResume(true)}>↺ 처음부터</button>
      </div>
    );
  // 긴 대답을 읽고 있을 때만 (짧은 말은 금방 끝난다)
  if (!L.parts.length || L.done) return null;
  return (
    <div className="wk-ctl">
      <button onClick={sayPause}>⏸ 정지</button>
    </div>
  );
}

/** 말하는 중: 음악 앱 가사처럼 지금 문장이 가운데(또렷), 위는 한 말 · 아래는 할 말(흐리게) */
function Lyrics() {
  useVoice();
  const box = useRef<HTMLDivElement>(null);
  const v = speechLines();
  // 긴 대답은 읽기 문장들을 따라가고, 짧은 말(잘 못 들었어요 · 되묻기)은 한 줄
  const lines = v.parts.length ? v.parts : WK.sayText ? [WK.sayText] : [];
  const idx = v.parts.length ? Math.max(0, Math.min(v.idx, lines.length - 1)) : 0;
  const [y, setY] = useState(0);
  useEffect(() => {
    const b = box.current;
    const on = b?.querySelector<HTMLElement>('.wk-ly.on');
    if (!b || !on) return;
    setY(b.clientHeight / 2 - (on.offsetTop + on.offsetHeight / 2));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, lines.length, lines[idx]]);
  return (
    <div className="wk-lyrics" ref={box} aria-live="polite">
      <div className="wk-lys" style={{ transform: `translateY(${y}px)` }}>
        {lines.map((t, k) => (
          <p
            key={k}
            className={`wk-ly ${k === idx ? 'on' : k < idx ? 'past' : 'next'} ${Math.abs(k - idx) > 1 ? 'far' : ''}`}
          >
            {t}
          </p>
        ))}
      </div>
    </div>
  );
}

function Progress() {
  useEffect(() => {
    const h = setInterval(() => {
      const b = document.getElementById('wkpgbar'),
        t = document.getElementById('wkpgtxt');
      if (!b || !t) return;
      // 보통 몇 초면 오지만 대기열이면 더 걸려서 99% 에서 기다린다
      const p = Math.min(
        99,
        Math.max(
          1,
          Math.round(
            1 + 98 * (1 - Math.exp(-(performance.now() - WK.pgT0) / 4000)),
          ),
        ),
      );
      b.style.width = p + '%';
      t.textContent = p + '%';
    }, 90);
    return () => clearInterval(h);
  }, []);
  return (
    <div className="wk-pg">
      <div className="wk-pgb">
        <i id="wkpgbar" />
      </div>
      <span id="wkpgtxt">1%</span>
    </div>
  );
}

/** 콘솔 레이아웃에 한 번 둔다: 떠 있는 버튼 + 큐브 화면 */
export function WakeLayer() {
  useWake();
  const { me } = useMe();
  router = useRouter();
  const allowed = !!me && (me.access.ai ?? 'NONE') !== 'NONE';

  // 켜 둔 기기는 마이크 권한이 이미 있으면 바로, 없으면 첫 터치 때 다시 듣기 시작
  useEffect(() => {
    if (!allowed || !wakeAvailable() || !prefOn()) return;
    let gone = false;
    const onTap = (e: Event) => {
      // 떠 있는 버튼은 그 버튼이 알아서 한다 (켜짐/꺼짐을 눌렀는데 켰다 바로 끄지 않게)
      if ((e.target as Element | null)?.closest?.('.wkfab')) return;
      off();
      if (!gone && !WK.on) void wakeStart(true);
    };
    // 아이폰은 빈 곳을 누르면 click 이 안 올 때가 있어 touchend 도 본다
    const off = () => {
      document.removeEventListener('click', onTap, true);
      document.removeEventListener('touchend', onTap, true);
    };
    const wait = () => {
      document.addEventListener('click', onTap, true);
      document.addEventListener('touchend', onTap, true);
    };
    void (async () => {
      let st = '';
      try {
        st = (
          await navigator.permissions.query({
            name: 'microphone' as PermissionName,
          })
        ).state;
      } catch {}
      if (gone || WK.on) return;
      // 앱: 마이크를 이미 허용했으면 바로 듣는다 (오디오 처리가 멈춰 있으면 첫 터치 때 깨운다).
      // 아직이면 앱을 처음 열 때 한 번만 묻고, 그 뒤로는 열 때 묻지 않는다 — 비서를 누르면 그때 묻는다
      if (inApp() && !srMode()) {
        const mic = (await getDevicePerms())?.mic;
        if (gone || WK.on) return;
        // 예전 아이폰 앱(빌드 7 이하, 권한 다리 kkPerm 없음)은 웹 마이크 허용을 앱이 대신 해 주지 못해
        // 열 때마다 사이트 주소로 묻는다 → 열 때는 켜지 않고, 🎙 · 비서를 누를 때만 듣는다
        if (!mic && isIOS()) return;
        const ok = mic ? mic === 'granted' : localStorage.getItem(MIC_OK) === '1';
        if (ok) return void wakeStart(true);
        if (localStorage.getItem(MIC_ASKED)) return;
        localStorage.setItem(MIC_ASKED, '1');
        return void wakeStart(true);
      }
      if (st === 'granted' && srMode()) void wakeStart(true);
      else wait();
    })();
    return () => {
      gone = true;
      off();
    };
  }, [allowed]);

  // 앱(시리 · 제어 센터 · 안드로이드 항상 듣기)이 부르는 입구: window.kkWakeNow(), 아니면 /ai?voice=1 로 연다
  useEffect(() => {
    if (!allowed) return;
    const w = window as unknown as { kkWakeNow?: () => void };
    w.kkWakeNow = () => void wakeNow();
    const q = new URLSearchParams(location.search);
    let t: ReturnType<typeof setTimeout> | undefined;
    if (q.get('voice') === '1') {
      q.delete('voice');
      const rest = q.toString();
      history.replaceState(
        history.state,
        '',
        location.pathname + (rest ? `?${rest}` : '') + location.hash,
      );
      t = setTimeout(() => void wakeNow(), 600);
    }
    return () => {
      if (t) clearTimeout(t);
      if (w.kkWakeNow) delete w.kkWakeNow;
    };
  }, [allowed]);

  // 화면을 내렸다 오면 녹음이 멈춰 있을 수 있어 다시 연다
  useEffect(() => {
    const vis = () => {
      if (document.visibilityState !== 'visible' || !WK.on || WK.busy) return;
      abortRec();
      setTimeout(wakeLoop, 400);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && WK.stage) end('esc');
    };
    document.addEventListener('visibilitychange', vis);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      document.removeEventListener('keydown', esc);
    };
  }, []);

  // 마이크가 막혀 있으면 안내 (기존 micWarn)
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    window.addEventListener('kk-perm', onPermState);
    return () => window.removeEventListener('kk-perm', onPermState);
  }, []);
  // 기기 · 브라우저에 따라 달라지는 것은 화면이 뜬 뒤에 그린다 (서버 그림과 어긋나지 않게)
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // 아이폰: 오디오 처리가 멈춰 있으면 '한 번 눌러 주세요'
  useEffect(() => {
    onMicStall((v) => {
      WK.stalled = v;
      emit();
    });
    return () => onMicStall(null);
  }, []);
  // 첫 대답 목소리를 미리 받아 둔다 (한 번 받으면 기기에 남아 다음부터 바로 나온다)
  useEffect(() => {
    if (allowed) [GREET, MISS].forEach(prefetchShort);
  }, [allowed]);
  useEffect(() => {
    if (!allowed) return;
    // 앱(권한 다리 kkPerm 있음): 웹뷰의 사이트 권한이 아니라 휴대폰의 앱 마이크 권한으로 본다.
    // 'denied' = 휴대폰이 더는 묻지 못하는 상태(설정에서만 켬). 설정에서 켜고 돌아오면 다시 읽어 안내를 닫는다
    if (inApp() && (window as unknown as { kkPerm?: unknown }).kkPerm) {
      const check = () => void getDevicePerms().then((p) => setBlocked(p?.mic === 'denied'));
      const t = setTimeout(check, 2500);
      const vis = () => document.visibilityState === 'visible' && check();
      document.addEventListener('visibilitychange', vis);
      return () => {
        clearTimeout(t);
        document.removeEventListener('visibilitychange', vis);
      };
    }
    const t = setTimeout(async () => {
      try {
        const p = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        setBlocked(p.state === 'denied');
        p.onchange = () => setBlocked(p.state === 'denied');
      } catch {}
    }, 2500);
    return () => clearTimeout(t);
  }, [allowed]);

  if (!allowed) return null;
  const S = WK.stage;
  const label = WK.on
    ? WK.stalled
      ? '화면을 한 번 눌러 주세요 (듣기 시작)'
      : '“깍두기” 대기 중'
    : mounted && isIOS() && wakeAvailable() && prefOn()
      ? '화면을 누르면 “깍두기” 듣기 시작'
      : '깍두기 상담';
  return (
    <>
      {/* 기존 wakeFab: 누르면 깍두기 상담, 🎙 은 음성으로 부르기 */}
      <button
        id="wkfab"
        className={`wkfab ${WK.on ? 'on' : ''} ${WK.hear ? 'hear' : ''}`}
        title="깍두기 상담 (글 · 사진 · PDF)"
        onClick={() =>
          window.dispatchEvent(new CustomEvent('kk:consult', { detail: '' }))
        }
      >
        <Cube cls="mini" />
        <span>{label}</span>
        {mounted && wakeAvailable() && (
          <i
            className="wk-mic"
            title="음성으로 부르기"
            onClick={(e) => {
              e.stopPropagation();
              wakeNow();
            }}
          >
            🎙
          </i>
        )}
      </button>
      {WK.hint && <div className="wkfabh show">들은 말: {WK.hint}</div>}
      {WK.micNeed && (
        <div className="micwarn">
          <b>🎙 마이크를 허용해 주세요</b>
          <span>
            {WK.micNeed === 'ask'
              ? '깍두기가 말을 들으려면 마이크 허용이 필요해요.'
              : WK.micNeed === 'denied'
                ? '휴대폰 설정 › 권한 › 마이크를 허용으로 바꾸고 돌아오면 바로 들어요.'
                : '휴대폰 음성 인식이 마이크를 못 쓰고 있어요. 설정에서 마이크 권한을 확인해 주세요.'}
          </span>
          <button className="micwarn-btn" onClick={micAllow}>
            {WK.micNeed === 'ask' ? '마이크 허용하기' : '설정 열기'}
          </button>
          <button
            onClick={() => {
              WK.micNeed = '';
              WK.micRetry = false;
              emit();
            }}
            aria-label="닫기"
          >
            ✕
          </button>
        </div>
      )}
      {!WK.micNeed && blocked && WK.on === false && prefOn() && (
        <div className="micwarn">
          <b>🎙 마이크가 차단돼 있어요</b>
          <span>
            “깍두기야”를 들으려면{' '}
            {isIOS()
              ? inApp()
                ? '설정 › 깍두기 본사 › 마이크'
                : '설정 › 이 앱(또는 Safari) › 마이크'
              : inApp()
                ? '휴대폰 설정 › 애플리케이션 › 깍두기 본사 › 권한 › 마이크'
                : standalone()
                  ? 'Chrome › ⋮ › 설정 › 사이트 설정 › 마이크 › 이 사이트'
                  : '주소창 왼쪽 아이콘 › 마이크'}{' '}
            › <b>허용</b>으로 바꿔 주세요.
          </span>
          {inApp() && (
            // 앱: 다시 물을 수 있으면 휴대폰이 묻고, 아니면 설정의 이 앱 화면을 연다
            <a className="micwarn-go" onClick={() => askDevicePerm('mic')}>
              마이크 켜기 ›
            </a>
          )}
          <button onClick={() => setBlocked(false)}>✕</button>
        </div>
      )}
      {S && WK.inChat && (
        // AI 비서 대화 화면에서는 3D 화면 없이 위쪽 작은 막대로: 대답 말풍선을 보면서 이어서 묻는다
        <div className={`wkbar st-${S}`} role="status" aria-live="polite">
          <Cube cls={`mini ${S}`} />
          {S === 'say' ? (
            <SayLine />
          ) : (
            <div className="wkbar-t">
              <b>{WK.title}</b>
              {WK.said || WK.saidNote ? <span className={WK.said ? '' : 'mut'}>{WK.said ? `“${WK.said}”` : WK.saidNote}</span> : WK.sub && <span>{WK.sub}</span>}
            </div>
          )}
          {!srMode() && (S === 'listen' || S === 'follow') && (
            <div className="lvl" id="wklvl">
              {Array.from({ length: 5 }, (_, k) => (
                <i key={k} />
              ))}
            </div>
          )}
          <button className="wkbar-x" onClick={() => end('btn')} aria-label="깍두기 끝내기">
            끝내기
          </button>
        </div>
      )}
      {S && !WK.inChat && (
        <div
          className={`wkov wk3d st-${S}${WK.leaving ? ' wk-leave' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label="깍두기"
        >
          {/* 카드 없이 화면 전체: 떠 있는 3D 깍두기 + 글 + 아래 닫기 버튼 */}
          <div className="wk-stage">
            <div
              className="wk-float"
              // 읽는 중에 깍두기를 누르면 읽기를 멈추고 다시 듣는다 ("깍두기야"를 못 듣는 휴대폰도)
              onClick={S === 'say' || S === 'paused' ? () => void onWake('') : undefined}
              style={S === 'say' || S === 'paused' ? { cursor: 'pointer' } : undefined}
            >
              <div className="wk-glow" />
              <Cube cls={`xl ${S}`} />
            </div>
            <div className="wk-shadow" />
            {S === 'say' ? (
              <>
                <Lyrics />
                {(WK.bargeOn || WK.bargeTxt) && (
                  <div className="wk-said none" style={{ marginTop: 8 }}>
                    <span className="wk-said-l">{WK.bargeOn ? '🎙 “깍두기야” 듣는 중 · 들린 말' : '🎙'}</span>
                    <i>{WK.bargeTxt || '…'}</i>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="wk-t">{WK.title}</div>
                <div className="wk-s">{WK.sub}</div>
              </>
            )}
            {S === 'think' && <Progress />}
            {(S === 'say' || S === 'paused') && <SayCtl paused={S === 'paused'} />}
            {!srMode() && (S === 'listen' || S === 'follow') && (
              <div className="lvl" id="wklvl">
                {Array.from({ length: 7 }, (_, k) => (
                  <i key={k} />
                ))}
              </div>
            )}
            {S !== 'say' && !(WK.said || WK.saidNote) && (
              <div className="wk-h">{WK.heard ? `“${WK.heard}”` : ''}</div>
            )}
            {/* 받아쓰기가 내 말을 어떤 글로 적었는지 그대로 (듣는 중엔 실시간, 못 적었으면 이유) */}
            {(WK.said || WK.saidNote) && (
              <div className={`wk-said${WK.said ? '' : ' none'}`}>
                <span className="wk-said-l">받아 적은 말</span>
                {WK.said ? <b>{WK.said}</b> : <i>{WK.saidNote}</i>}
              </div>
            )}
            {/* 목소리 등록 · “깍두기야” 듣기가 아직이면 깍두기 아래에서 바로 설정 */}
            <WakeSetupHint
              on={WK.on}
              onGo={(need) => {
                end('btn');
                if (need === 'enroll') openWakeSetup();
                else void wakeStart();
              }}
            />
          </div>
          <div className="wk-foot">
            <div className="wk-tip">
              {S === 'paused'
                ? '깍두기를 누르면 새로 물어볼 수 있어요'
                : S === 'say'
                ? bargeOk()
                  ? '“깍두기야” 하거나 깍두기를 누르면 멈추고 다시 들어요'
                  : '깍두기를 누르면 멈추고 다시 들어요'
                : '“잘못 불렀어” · “닫아”라고 말해도 닫혀요'}
            </div>
            <button
              className="wk-cta"
              onClick={() => end('btn')}
              title="닫기 (Esc)"
            >
              닫기
            </button>
          </div>
        </div>
      )}
      <WakeSetupSheet onReady={() => void wakeStart()} />
    </>
  );
}
