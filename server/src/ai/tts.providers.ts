/**
 * 읽어주기 목소리 공급자. Claude 에는 음성 합성이 없어서 목소리만 Gemini 또는 OpenAI 를 쓴다.
 * 화면은 공급자를 모르고 /tts 에서 WAV 만 받는다. 브랜드마다 TTS_PROVIDER 와 그 키만 넣으면 된다.
 * 목소리는 기존 본사앱 이름(Autonoe 등)으로 받고, 공급자마다 가까운 목소리로 바꿔 부른다.
 */
export type TtsProviderKey = 'gemini' | 'openai';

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
