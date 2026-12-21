import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  GOOGLE_TIERS,
  googleTiersFor,
  GoogleTts,
  type GoogleTier,
  TTS_VOICES,
  ttsChars,
  ttsProviderFromEnv,
  TtsError,
  type TtsProvider,
  type TtsVoice,
} from './tts.providers';

/** 이번 달 Google 목소리 종류별로 쓴 글자 (Setting 'tts.google:YYYY-MM', 달은 Google 청구 기준 미국 태평양 시간) */
const usageKey = (d = new Date()) =>
  'tts.google:' +
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' })
    .format(d)
    .slice(0, 7);

/**
 * 읽어주기 목소리 (기존 kkTts). 문장 묶음을 WAV 한 개로 만들어 base64 로 돌려준다.
 * 순서: Google Cloud(GOOGLE_TTS_API_KEY, 종류별 매달 무료 범위 안에서) → OpenAI(tts.providers.ts, Gemini 는 쓰지 않음).
 * 다 실패하면 503 → 화면이 기기 목소리로 읽는다.
 * 같은 문장은 여러 기기가 다시 부르므로 메모리에 최근 것을 둔다.
 */
@Injectable()
export class TtsService {
  private readonly logger = new Logger(TtsService.name);
  private readonly cache = new Map<string, string>();
  private readonly google: GoogleTts | null;
  private readonly other: TtsProvider | null;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    const g = config.get<string>('GOOGLE_TTS_API_KEY');
    this.google = g ? new GoogleTts(g) : null;
    this.other = ttsProviderFromEnv((k) => config.get<string>(k));
  }

  async speak(texts: string[], voice?: string): Promise<string> {
    if (!this.google && !this.other)
      throw new ServiceUnavailableException('AI 목소리 키가 없어요.');
    const v: TtsVoice =
      voice && voice in TTS_VOICES ? (voice as TtsVoice) : 'Autonoe';
    const text = texts.join('\n');
    const ck = `${v}|${text}`;
    const hit = this.cache.get(ck);
    if (hit) return hit;

    const errs: TtsError[] = [];
    let wav: Buffer | null = null;

    // 1) Google: 무료 범위가 남은 종류부터
    if (this.google) {
      const len = ttsChars(text);
      for (const tier of googleTiersFor(await this.used(), len)) {
        try {
          wav = await this.google.speak(text, v, tier);
          await this.count(tier, len);
          break;
        } catch (e) {
          const err = e instanceof TtsError ? e : new TtsError(String(e));
          errs.push(err);
          this.logger.warn(`TTS ${err.status ?? ''}: ${err.message}`);
          // 키 · 결제 문제면 다른 종류도 안 된다
          if (err.status === 401 || err.status === 403) break;
        }
      }
    }

    // 2) 예비: Gemini · OpenAI
    if (!wav && this.other) {
      try {
        wav = await this.other.speak(text, v);
      } catch (e) {
        const err = e instanceof TtsError ? e : new TtsError(String(e));
        errs.push(err);
        this.logger.warn(
          `${this.other.key} TTS ${err.status ?? ''}: ${err.message}`,
        );
      }
    }

    if (!wav) {
      // 사용량 초과는 화면이 알아보도록 429 를 메시지에 남긴다
      const st =
        errs.find((e) => e.status === 429)?.status ?? errs.at(-1)?.status;
      throw new ServiceUnavailableException(
        `AI 목소리 생성 실패${st ? ` (${st})` : ''}`,
      );
    }
    const b64 = wav.toString('base64');
    this.cache.set(ck, b64);
    if (this.cache.size > 40) this.cache.delete([...this.cache.keys()][0]);
    return b64;
  }

  /** 이번 달 Google 목소리 사용량 (사용량 화면) */
  async googleUsage() {
    const used = await this.used();
    return {
      on: !!this.google,
      month: usageKey().slice(-7),
      tiers: GOOGLE_TIERS.map((t) => ({
        ...t,
        used: used[t.tier] ?? 0,
      })),
    };
  }

  private async used(): Promise<Partial<Record<GoogleTier, number>>> {
    const r = await this.prisma.setting.findUnique({
      where: { key: usageKey() },
    });
    return (r?.value ?? {}) as Partial<Record<GoogleTier, number>>;
  }

  /** 쓴 글자 더하기 (동시에 여러 번 와도 빠지지 않게 DB 에서 더한다) */
  private async count(tier: GoogleTier, n: number) {
    await this.prisma.$executeRaw`
      INSERT INTO "Setting" ("key", "value", "updatedAt")
      VALUES (${usageKey()}, jsonb_build_object(${tier}::text, ${n}::bigint), NOW())
      ON CONFLICT ("key") DO UPDATE SET
        "value" = jsonb_set(
          COALESCE("Setting"."value", '{}'::jsonb),
          ARRAY[${tier}::text],
          to_jsonb(COALESCE(("Setting"."value" ->> ${tier}::text)::bigint, 0) + ${n}::bigint)
        ),
        "updatedAt" = NOW()`.catch((e: Error) =>
      this.logger.warn(`TTS 글자 수 기록 실패: ${e.message}`),
    );
  }
}
