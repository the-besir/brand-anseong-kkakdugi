/**
 * 깍두기 호출: 들은 말을 가르는 규칙 (기존 본사앱 wakeMatch · smallTalk · WK_CLOSE).
 * 화면 · 마이크와 떼어 둔 순수 함수라 따로 시험해 볼 수 있다.
 */

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const JUNG = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const JONG = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';

/** 한글을 자모로 풀어 쓴다 (깍 → ㄲㅏㄱ) */
export function jamo(s: string) {
  let o = '';
  for (const ch of s) {
    const c = ch.charCodeAt(0) - 0xac00;
    if (c < 0 || c > 11171) {
      o += ch;
      continue;
    }
    o += CHO[Math.floor(c / 588)] + JUNG[Math.floor((c % 588) / 28)] + (c % 28 ? JONG[c % 28] : '');
  }
  return o;
}

/** 편집 거리 */
export function lev(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}

const WAKE_RE =
  /(깍\s?두\s?기|깍\s?뚜\s?기|까\s?두\s?기|까\s?뚜\s?기|각\s?두\s?기|각\s?뚜\s?기|깍\s?둑\s?이|깍\s?두\s?귀|꺅\s?두\s?기|깍\s?드\s?기|각\s?드\s?기|까\s?드\s?기)(야|아|씨)?[\s,.!?~]*/;
const WJ = jamo('깍두기');
const ALIKE = ['깍두기', '깍뚝이', '깍뚜기', '깍둑이'].map(jamo);

/**
 * '깍두기(야)'로 불렀는지. 불렀으면 뒤에 이어 말한 부분(rest)을 돌려준다.
 * '안성깍두기'처럼 상호로 말한 것은 부른 게 아니다.
 */
export function wakeMatch(t0: string): { rest: string } | null {
  const t = String(t0 || '').replace(/^[\s"'“”.,!?~\-–—]+/, '');
  if (!t) return null;
  const m = t.match(WAKE_RE);
  if (m && m.index !== undefined) {
    const before = t.slice(0, m.index);
    if (!/안성\s?$/.test(before) && (m[2] || !before.trim())) return { rest: t.slice(m.index + m[0].length).trim() };
  }
  // 소리가 비슷하면 호출로 본다 (앞쪽 3단어 안에서만)
  const toks = t.trim().split(/\s+/);
  for (let i = 0; i < Math.min(3, toks.length); i++)
    for (const span of [1, 2, 3]) {
      if (i + span > toks.length) continue;
      if (i > 0 && /안성$/.test(toks[i - 1])) continue;
      const raw = toks
        .slice(i, i + span)
        .join('')
        .replace(/[.,!?~"'“”]/g, '');
      for (const L of [3, 2, 4]) {
        if (raw.length < L) continue;
        const cj = jamo(raw.slice(0, L));
        if (!/^[ㄱㄲㅋ]/.test(cj)) continue;
        if (i > 0 && !/^(야|아|이야)/.test(raw.slice(L))) continue;
        if (lev(cj, WJ) <= 2) {
          const tail = raw.slice(L).replace(/^(야|아|씨|님|이야|이)/, '');
          return { rest: (tail + ' ' + toks.slice(i + span).join(' ')).trim() };
        }
      }
    }
  // 짧게 부른 말 하나('까뚜기야', '각적이야')는 조금 더 너그럽게
  const t2 = t.replace(/[.,!?~"'“”\s]/g, '');
  const mm = t2.match(/^(.{2,3}기)(야|아)?$/);
  if (mm && toks.length <= 2 && lev(jamo(mm[1]), WJ) <= 4) return { rest: '' };
  const m2 = t2.match(/^(.{2,4}?)(이야|야|아)$/);
  if (m2 && toks.length <= 3 && t2.length <= 6 && ALIKE.some((w) => lev(jamo(m2[1]), w) <= 2)) return { rest: '' };
  const m3 = t2.match(/^(.{2,4})(이야|야|아)$/);
  if (m3 && toks.length <= 3 && t2.length <= 6 && /^[ㄱㄲㅋ]/.test(jamo(m3[1])) && ALIKE.some((w) => lev(jamo(m3[1]), w) <= 3))
    return { rest: '' };
  return null;
}

/** 부른 말에서 호출어를 떼어 낸 명령 */
export const stripWake = (t: string) => {
  const m = wakeMatch(t);
  return m && m.rest ? m.rest : t.trim();
};

/** 받아쓰기가 조용할 때 지어내는 글 (유튜브 자막 · 괄호 한 덩어리 · 같은 말 반복 · 안내문 되읊기) */
export function sttJunk(t0: string) {
  const t = String(t0 || '').trim();
  if (!t) return true;
  if (/^[[(（【].*[\])）】]\.?$/.test(t)) return true;
  if (/(영상|구독|시청해|좋아요와|자막|MBC|KBS|SBS|다음 영상)/.test(t)) return true;
  if (/(프랜차이즈 본사 대표가|음성\s?비서|받아\s?적|에게 하는 말)/.test(t)) return true;
  const w = t.split(/\s+/);
  if (w.length >= 6 && new Set(w).size <= w.length / 3) return true;
  return /(.{2,12})\1{3,}/.test(t.replace(/\s/g, ''));
}

/** "잘못 불렀어", "닫아", 그냥 "아니야" → 대화 닫기 (승인 대기 중의 "아니"는 취소로 먼저 처리된다) */
export const isClose = (t: string) =>
  /^(아니|아니야|아니요|아니에요|아녜요|아뇨|아냐|아니다|노노|없어|없어요|없습니다)[.!?~\s요]*$/.test(t.trim()) ||
  /(잘\s?못\s?(눌|불|부르|부른|누르|누른|켰|건드)|실수로|아무것도\s?아니|아무\s?일\s?아니|부른\s?거\s?아니|안\s?불렀|^(아니야?\s*)?(됐어|됐다|괜찮아|닫아|닫아\s?줘|창\s?닫아|꺼|꺼\s?줘|그만|그만해|나가|종료|끝)[.!~\s요]*$)/.test(
    t.trim(),
  );

export const isYes = (t: string) => /^(응|네|예|어|그래|좋아|해줘|해 줘|진행|실행|ㅇㅇ|웅|넵|넹|오케이|ok|맞아|부탁|그렇게 해)/i.test(t.trim());
export const isNo = (t: string) => /^(아니|아냐|취소|하지 마|하지마|안 해|안해|됐어|노|no|그만)/i.test(t.trim());
/** 다시 말해 달라 */
export const isAgain = (t: string) => /^(다시|한\s?번\s?더|못\s?들었|뭐라고|잘\s?못\s?들었|다시\s?(말해|알려|해)\s?줘?)/.test(t.trim());
/** 이름만 다시 부름 */
export const isCallOnly = (t: string) => /^(깍두기야?|깍뚜기야|각두기야|야|저기요)[.!?~\s]*$/.test(t.trim());

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** 인사 · 감사 · 마무리는 AI 를 부르지 않고 바로 답한다. end 면 말하고 대화를 닫는다 */
export function smallTalk(t: string, hour: number): { say: string; end?: boolean } | null {
  const x = t.replace(/[.!?~\s]+$/g, '');
  if (
    /^(고마워|고맙|감사|수고|고생|됐어|됐다|그만|끝|이제 됐|알았어|알겠어|잘 들었|없어|아니 없어|이상이야|오케이|ok)/i.test(x) ||
    /(고마워|고맙습니다|감사합니다|고생했어|고생했다|수고했어|수고했다|그만해|이제 됐어|됐어 이제)$/.test(x)
  )
    return { say: pick(['네, 대표님! 또 불러 주세요.', '감사합니다, 대표님. 필요하시면 언제든 깍두기를 불러 주세요.', '네, 수고하셨습니다 대표님! 또 불러 주세요.']), end: true };
  if (/(잘했|최고|똑똑|대단|굿|짱|훌륭|멋져)/.test(x)) return { say: '감사합니다, 대표님! 더 필요하신 거 있으면 말씀해 주세요.' };
  if (/^(안녕|좋은 아침|굿모닝|하이|반가워|좋은 오후|좋은 저녁)/.test(x)) return { say: `${hour < 12 ? '좋은 아침입니다' : '안녕하세요'}, 대표님! 무엇을 도와드릴까요?` };
  if (/(너 누구|넌 누구|이름이 뭐|누구야)/.test(x)) return { say: '저는 안성깍두기 본사 비서, 깍두기예요. 매출, 발주, 리뷰, 일정까지 말로 도와드려요.' };
  if (/^(잠깐|기다려|잠시만)/.test(x)) return { say: '네, 기다릴게요. 준비되시면 말씀해 주세요.' };
  return null;
}

/** 대답이 되묻는 말로 끝나면 한 번 더 듣는다 */
export const asksBack = (s: string) => /(까요|할까|드릴까|맞나요|맞아요\?|어떠세요|말씀해 ?주세요|골라 ?주세요|\?)[?.!\s]*$/.test(String(s || '').trim());

/** 말로 읽을 글: 너무 길면 앞부분만 (나머지는 AI 비서 화면에서) */
export function sayText(answer: string, maxLines = 8) {
  const L = String(answer || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return L.slice(0, maxLines).join('\n');
}

/** 음성 보정 사전 한 줄: 이렇게 들리면 → 이렇게 고치기 (기존 D.settings.voiceFix) */
export type VoiceFix = { from: string; to: string; at?: string };

/** 기본으로 고치는 말 (기존 앱 음성 설정 탭의 '기본으로 고치는 것') */
const BASE_FIX: [RegExp, string][] = [
  [/주꾸미|쭈구미|주구미|쭈꾸 미/g, '쭈꾸미'],
  [/발추/g, '발주'],
  [/배출/g, '매출'],
  [/로얄티|로얄 티/g, '로열티'],
  [/부리핑|브리 핑/g, '브리핑'],
  [/감행\s?계약서|가맹\s계약서/g, '가맹계약서'],
  [/지엘\s?시티|지웰\s시티/g, '지웰시티'],
  [/5창점|오\s창점/g, '오창점'],
  [/(\d+)\s?동(?=\s|$|만|씩)/g, '$1통'],
  [/(본|오창|동탄|진사리|박달|경기광주|구리갈매|청주지웰시티)\s+점/g, '$1점'],
];
const NUM: Record<string, string> = { 한: '1', 두: '2', 세: '3', 네: '4', 다섯: '5', 여섯: '6', 일곱: '7', 여덟: '8', 아홉: '9', 열: '10' };

/** 들은 말을 고친다: 기본 보정 → 숫자 말(다섯 통 → 5통) → 내가 넣은 규칙 */
export function voiceFix(t: string, rules: VoiceFix[] = []) {
  let s = String(t || '');
  for (const [re, to] of BASE_FIX) s = s.replace(re, to);
  s = s.replace(/(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s?(통|개|박스|봉|kg|키로|킬로)/g, (_, n: string, u: string) => NUM[n] + u);
  for (const r of rules) if (r.from) s = s.split(r.from).join(r.to);
  return s.trim();
}
