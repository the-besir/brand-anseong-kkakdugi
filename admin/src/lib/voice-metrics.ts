import { lev } from './wake-rules';

/** 채점용: 띄어쓰기 · 문장부호를 빼고 비교한다 (받아쓰기마다 띄어쓰기가 달라서) */
export const normSay = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/[\s.,!?~"'“”‘’·…\-–—()[\]]/g, '');

/** 글자 오류율(CER): 정답 대비 고쳐야 할 글자 수 비율. 0 이면 완벽, 1 이면 전부 틀림 */
export function cer(ref: string, hyp: string) {
  const r = normSay(ref),
    h = normSay(hyp);
  if (!r) return h ? 1 : 0;
  return Math.min(1, lev(r, h) / r.length);
}

export const sameSay = (a: string, b: string) => normSay(a) === normSay(b);

/** 이 기기 이름표 (기록 · 시험 결과를 기기별로 나눈다) */
export function deviceTag() {
  if (typeof navigator === 'undefined') return '?';
  const ua = navigator.userAgent;
  const app = /AnseongKkakdugi\/\w+ (iOS|Android)/.exec(ua);
  if (app) return app[1] === 'iOS' ? 'ios-app' : 'android-app';
  const ios =
    /iPhone|iPad|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const os = ios ? 'iphone' : /Android/.test(ua) ? 'android' : 'pc';
  const br = /Edg\//.test(ua)
    ? 'edge'
    : /SamsungBrowser/.test(ua)
      ? 'samsung'
      : /Firefox|FxiOS/.test(ua)
        ? 'firefox'
        : /Chrome|CriOS/.test(ua)
          ? 'chrome'
          : /Safari/.test(ua)
            ? 'safari'
            : 'etc';
  return `${os}-${br}`;
}
