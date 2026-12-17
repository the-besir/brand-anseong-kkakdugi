/**
 * 읽어주기 목소리 공급자. Claude 에는 음성 합성이 없어서 목소리만 Gemini 또는 OpenAI 를 쓴다.
 * 화면은 공급자를 모르고 /tts 에서 WAV 만 받는다. 브랜드마다 TTS_PROVIDER 와 그 키만 넣으면 된다.
 * 목소리는 기존 본사앱 이름(Autonoe 등)으로 받고, 공급자마다 가까운 목소리로 바꿔 부른다.
 */
export type TtsProviderKey = 'gemini' | 'openai' | 'google';

/** 화면에서 고르는 목소리 (기존 본사앱 설정과 같은 이름) */
export const TTS_VOICES = {
  Autonoe: '밝고 상냥한',
  Laomedeia: '신나고 경쾌한',
  Zephyr: '산뜻하고 또렷한',
  Leda: '상큼하고 어린',
  Aoede: '부드럽고 편안한',
  Sulafat: '따뜻한',
} as const;
export type TtsVoice = keyof typeof TTS_VOICES;

export interface TtsProvider {
  readonly key: TtsProviderKey;
  /** 문장 묶음을 WAV 한 개로 */
  speak(text: string, voice: TtsVoice): Promise<Buffer>;
}

export class TtsError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

const STYLE =
  '밝고 상냥한 한국어 여성 목소리로, 또박또박 자연스럽게 읽어 주세요.';

/** 지금 쓰는 Gemini 목소리 모델. 2.5 미리보기(gemini-2.5-flash-preview-tts)는 2026-12-18 종료 */
export const GEMINI_TTS_MODEL = 'gemini-3.8-flash-tts';

/**
 * Gemini 요청 본문. 3.x 부터는 text 를 글자 그대로 읽어서 말투 지시를 speech_metadata.style 에 따로 넣고,
 * 목소리는 voiceConfig.voice 로 준다. 2.x 는 예전처럼 말투를 글 앞에 붙이고 prebuiltVoiceConfig 로.
 */
export function geminiTtsBody(model: string, text: string, voice: TtsVoice) {
  if (/^gemini-2\./.test(model))
    return {
      contents: [{ parts: [{ text: `${STYLE}\n${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
        },
      },
    };
  return {
    contents: [
      { role: 'user', parts: [{ text, speech_metadata: { style: STYLE } }] },
    ],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { voice } },
    },
  };
}

/** 응답 소리 → WAV. 3.x 는 WAV(RIFF 머리 포함)로 오고, 2.x 는 머리 없는 PCM 이라 머리를 붙인다 */
export function geminiAudioToWav(b64: string, mimeType = '') {
  const buf = Buffer.from(b64, 'base64');
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF') return buf;
  const rate = Number(/rate=(\d+)/.exec(mimeType)?.[1]) || 24000;
  return pcmToWav(buf, rate);
}

/** 모델이 없어졌거나 종료됐다는 응답 (다음 모델로 넘어간다) */
const gone = (status: number, msg: string) =>
  status === 404 ||
  (status === 400 &&
    /not found|not supported|deprecat|no longer|shut ?down|retired/i.test(msg));

/** Gemini TTS. 기존 본사앱(kkTts)이 쓰던 방식 */
export class GeminiTts implements TtsProvider {
  readonly key = 'gemini';
  /** 정한 모델이 종료되면 지금 모델로 넘어간다 (환경변수에 옛 이름이 남아 있어도 읽어주기가 끊기지 않게) */
  private readonly models: string[];

  constructor(
    private readonly apiKey: string,
    model = GEMINI_TTS_MODEL,
  ) {
    this.models = [...new Set([model, GEMINI_TTS_MODEL])];
  }

  async speak(text: string, voice: TtsVoice) {
    let last: TtsError | null = null;
    for (const model of this.models) {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': this.apiKey,
          },
          body: JSON.stringify(geminiTtsBody(model, text, voice)),
        },
      );
      if (!r.ok) {
        const msg = (await r.text()).slice(0, 300);
        last = new TtsError(`${model}: ${msg}`, r.status);
        if (gone(r.status, msg)) continue;
        throw last;
      }
      const j = (await r.json()) as {
        candidates?: {
          content?: {
            parts?: { inlineData?: { data: string; mimeType?: string } }[];
          };
        }[];
      };
      const d = j.candidates?.[0]?.content?.parts?.find(
        (p) => p.inlineData,
      )?.inlineData;
      if (!d) throw new TtsError(`${model}: 빈 응답`);
      return geminiAudioToWav(d.data, d.mimeType);
    }
    throw last ?? new TtsError('목소리 모델이 없어요');
  }
}

/**
 * Google Cloud Text-to-Speech. 목소리 종류마다 매달 무료 글자 수가 따로 있어서(가격표 2026-12),
 * 서버가 이번 달 쓴 글자를 세다가 95% 에 닿으면 다음 종류로 넘어간다 (tts.service.ts).
 * 순서: WaveNet → Neural2 → Chirp 3 HD → Standard. 다 쓰면 Gemini · 기기 목소리.
 */
export type GoogleTier = 'wavenet' | 'neural2' | 'chirp3' | 'standard';
export const GOOGLE_TIERS: { tier: GoogleTier; label: string; free: number }[] =
  [
    { tier: 'wavenet', label: 'WaveNet', free: 4_000_000 },
    { tier: 'neural2', label: 'Neural2', free: 1_000_000 },
    { tier: 'chirp3', label: 'Chirp 3 HD', free: 1_000_000 },
    { tier: 'standard', label: 'Standard', free: 4_000_000 },
  ];
/** 무료 범위의 이만큼까지만 쓴다 (Google 이 세는 방식과 조금 달라도 넘지 않게) */
export const GOOGLE_FREE_USE = 0.95;

/** 화면 목소리 → 한국어 여성 목소리. A · B 가 여성(WaveNet · Neural2 · Standard). Chirp 3 HD 는 같은 이름이 있다 */
const KO_FEMALE: Record<TtsVoice, 'A' | 'B'> = {
  Autonoe: 'A',
  Laomedeia: 'A',
  Zephyr: 'A',
  Leda: 'B',
  Aoede: 'B',
  Sulafat: 'B',
};
export function googleVoiceName(tier: GoogleTier, voice: TtsVoice) {
  if (tier === 'chirp3') return `ko-KR-Chirp3-HD-${voice}`;
  const kind = { wavenet: 'Wavenet', neural2: 'Neural2', standard: 'Standard' }[
    tier
  ];
  return `ko-KR-${kind}-${KO_FEMALE[voice]}`;
}

/** 이번 달 쓴 글자로 이 글을 무료로 읽을 수 있는 첫 종류들 (순서대로) */
export function googleTiersFor(
  used: Partial<Record<GoogleTier, number>>,
  len: number,
): GoogleTier[] {
  return GOOGLE_TIERS.filter(
    (t) => (used[t.tier] ?? 0) + len <= t.free * GOOGLE_FREE_USE,
  ).map((t) => t.tier);
}

/** 글자 수 (Google 은 글자 단위로 센다. 띄어쓰기 · 줄바꿈 포함) */
export const ttsChars = (text: string) => [...text].length;

export class GoogleTts {
  readonly key = 'google';

  constructor(private readonly apiKey: string) {}

  async speak(text: string, voice: TtsVoice, tier: GoogleTier) {
    const r = await fetch(
      'https://texttospeech.googleapis.com/v1/text:synthesize',
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          input: { text },
          voice: { languageCode: 'ko-KR', name: googleVoiceName(tier, voice) },
          // LINEAR16 은 WAV 머리가 붙어 온다
          audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: 24000 },
        }),
      },
    );
    if (!r.ok)
      throw new TtsError(
        `google ${tier}: ${(await r.text()).slice(0, 300)}`,
        r.status,
      );
    const j = (await r.json()) as { audioContent?: string };
    if (!j.audioContent) throw new TtsError(`google ${tier}: 빈 응답`);
    return geminiAudioToWav(j.audioContent);
  }
}

/** OpenAI TTS. 목소리 이름이 달라 가까운 것으로 바꾼다 */
const OPENAI_VOICE: Record<TtsVoice, string> = {
  Autonoe: 'coral',
  Laomedeia: 'shimmer',
  Zephyr: 'nova',
  Leda: 'shimmer',
  Aoede: 'sage',
  Sulafat: 'marin',
};

export class OpenAiTts implements TtsProvider {
  readonly key = 'openai';

  constructor(
    private readonly apiKey: string,
    private readonly model = 'gpt-4o-mini-tts',
  ) {}

  async speak(text: string, voice: TtsVoice) {
    const r = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        voice: OPENAI_VOICE[voice],
        input: text,
        instructions: STYLE,
        response_format: 'wav',
      }),
    });
    if (!r.ok) throw new TtsError((await r.text()).slice(0, 300), r.status);
    return Buffer.from(await r.arrayBuffer());
  }
}

function pcmToWav(pcm: Buffer, rate: number) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // 모노
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

/**
 * 환경변수로 공급자를 만든다.
 * TTS_PROVIDER 가 없으면 키가 있는 쪽(Gemini 먼저)을 쓰고, 둘 다 없으면 null → 화면이 기기 목소리로 읽는다.
 */
export function ttsProviderFromEnv(
  env: (k: string) => string | undefined,
): TtsProvider | null {
  const gemini = env('GEMINI_API_KEY'),
    openai = env('OPENAI_API_KEY');
  const want =
    (env('TTS_PROVIDER') as TtsProviderKey | undefined) ||
    (gemini ? 'gemini' : openai ? 'openai' : undefined);
  if (want === 'gemini' && gemini)
    return new GeminiTts(gemini, env('GEMINI_TTS_MODEL') || undefined);
  if (want === 'openai' && openai)
    return new OpenAiTts(openai, env('OPENAI_TTS_MODEL') || undefined);
  return null;
}
