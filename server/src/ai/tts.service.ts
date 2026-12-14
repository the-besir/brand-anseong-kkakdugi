import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** 기존 본사앱 목소리 목록 (Gemini TTS 이름 → 설명) */
export const TTS_VOICES: Record<string, string> = {
  Autonoe: '밝고 상냥한',
  Laomedeia: '신나고 경쾌한',
  Zephyr: '산뜻하고 또렷한',
  Leda: '상큼하고 어린',
  Aoede: '부드럽고 편안한',
  Sulafat: '따뜻한',
};

/**
 * 읽어주기 목소리 (기존 kkTts). Gemini TTS 로 문장 묶음을 한 개의 WAV 로 만든다.
 * Claude 에는 음성 합성이 없어서 이 부분만 Gemini 를 쓴다. 키(GEMINI_API_KEY)가 없으면 503 → 화면이 기기 목소리로 읽는다.
 * 같은 문장은 여러 기기가 다시 부르므로 메모리에 최근 것을 둔다(무료 요금제 하루 사용량 절약).
 */
@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly cache = new Map<string, string>();

  constructor(private readonly config: ConfigService) {}

  async speak(texts: string[], voice = 'Autonoe'): Promise<string> {
    const key = this.config.get<string>('GEMINI_API_KEY');
    if (!key) throw new ServiceUnavailableException('AI 목소리 키가 없어요.');
    const v = TTS_VOICES[voice] ? voice : 'Autonoe';
    const text = texts.join('\n');
    const ck = `${v}|${text}`;
    const hit = this.cache.get(ck);
    if (hit) return hit;

    const model =
      this.config.get<string>('TTS_MODEL') ?? 'gemini-2.5-flash-preview-tts';
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `밝고 상냥한 목소리로, 또박또박 자연스럽게 읽어 주세요:\n${text}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: v } },
            },
          },
        }),
      },
    ).catch((e: Error) => {
      throw new ServiceUnavailableException(
        `AI 목소리 생성 실패: ${e.message}`,
      );
    });
    if (!r.ok) {
      const msg = (await r.text()).slice(0, 300);
      this.logger.warn(`Gemini TTS ${r.status}: ${msg}`);
      throw new ServiceUnavailableException(
        `AI 목소리 생성 실패 (${r.status})`,
      );
    }
    const j = (await r.json()) as {
      candidates?: {
        content?: {
          parts?: { inlineData?: { data: string; mimeType: string } }[];
        };
      }[];
    };
    const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
    if (!part?.inlineData) {
      throw new ServiceUnavailableException('AI 목소리 생성 실패 (빈 응답)');
    }
    // 응답은 헤더 없는 PCM(16비트 모노, rate=24000)이라 WAV 머리를 붙인다
    const rate =
      Number(/rate=(\d+)/.exec(part.inlineData.mimeType)?.[1]) || 24000;
    const wav = pcmToWav(
      Buffer.from(part.inlineData.data, 'base64'),
      rate,
    ).toString('base64');

    this.cache.set(ck, wav);
    if (this.cache.size > 40) this.cache.delete([...this.cache.keys()][0]);
    return wav;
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
