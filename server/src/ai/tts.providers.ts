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

/** Gemini TTS. 기존 본사앱(kkTts)이 쓰던 방식 */
export class GeminiTts implements TtsProvider {
  readonly key = 'gemini';

  constructor(
    private readonly apiKey: string,
    private readonly model = 'gemini-2.5-flash-preview-tts',
  ) {}

  async speak(text: string, voice: TtsVoice) {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${STYLE}\n${text}` }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } },
            },
          },
        }),
      },
    );
    if (!r.ok) throw new TtsError((await r.text()).slice(0, 300), r.status);
    const j = (await r.json()) as {
      candidates?: {
        content?: {
          parts?: { inlineData?: { data: string; mimeType: string } }[];
        };
      }[];
    };
    const d = j.candidates?.[0]?.content?.parts?.find(
      (p) => p.inlineData,
    )?.inlineData;
    if (!d) throw new TtsError('빈 응답');
    // 응답은 헤더 없는 PCM(16비트 모노, rate=24000)이라 WAV 머리를 붙인다
    const rate = Number(/rate=(\d+)/.exec(d.mimeType)?.[1]) || 24000;
    return pcmToWav(Buffer.from(d.data, 'base64'), rate);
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
