import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  TTS_VOICES,
  ttsProviderFromEnv,
  TtsError,
  type TtsProvider,
  type TtsVoice,
} from './tts.providers';

/**
 * 읽어주기 목소리 (기존 kkTts). 문장 묶음을 WAV 한 개로 만들어 base64 로 돌려준다.
 * 공급자(Gemini · OpenAI)는 tts.providers.ts. 공급자가 없거나 실패하면 503 → 화면이 기기 목소리로 읽는다.
 * 같은 문장은 여러 기기가 다시 부르므로 메모리에 최근 것을 둔다(무료 요금제 하루 사용량 절약).
 */
@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly cache = new Map<string, string>();
  private readonly provider: TtsProvider | null;

  constructor(config: ConfigService) {
    this.provider = ttsProviderFromEnv((k) => config.get<string>(k));
  }

  async speak(texts: string[], voice?: string): Promise<string> {
    const p = this.provider;
    if (!p) throw new ServiceUnavailableException('AI 목소리 키가 없어요.');
    const v: TtsVoice =
      voice && voice in TTS_VOICES ? (voice as TtsVoice) : 'Autonoe';
    const text = texts.join('\n');
    const ck = `${p.key}|${v}|${text}`;
    const hit = this.cache.get(ck);
    if (hit) return hit;

    let wav: string;
    try {
      wav = (await p.speak(text, v)).toString('base64');
    } catch (e) {
      const st = e instanceof TtsError ? e.status : undefined;
      this.logger.warn(`${p.key} TTS ${st ?? ''}: ${(e as Error).message}`);
      // 사용량 초과는 화면이 알아보도록 429 를 메시지에 남긴다
      throw new ServiceUnavailableException(
        `AI 목소리 생성 실패${st ? ` (${st})` : ''}`,
      );
    }
    this.cache.set(ck, wav);
    if (this.cache.size > 40) this.cache.delete([...this.cache.keys()][0]);
    return wav;
  }
}
