import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/** 호출어 · 명령마다 받아쓰기에 붙이는 안내 (기존 본사앱 kkStt 힌트) */
const HINT = {
  wake: '실제로 들린 소리만 그대로 적는다. 들리지 않은 단어 · 매장명 · 요청을 지어내거나 덧붙이지 않는다. "깍두기야"라고만 말했으면 "깍두기야" 한 단어만 적는다. 호출어가 깍두기/깍뚜기/까두기처럼 들리면 "깍두기야"로 적는다.',
  cmd: '프랜차이즈 본사 대표가 AI 비서 "깍두기"에게 하는 말이다. 들린 말을 그대로 적는다. 매장 이름(본점 · 오창 · 동탄 · 경기광주 · 구리갈매 · 진사리 · 박달 · 청주지웰시티 등)과 숫자 · 날짜는 들린 대로 정확히 적고, 들리지 않은 말은 지어내지 않는다.',
} as const;

const MAX_B64 = 900_000; // 16kHz 모노 16비트 WAV 약 20초

/**
 * 받아쓰기 (기존 kkStt). 브라우저 받아쓰기가 없는 곳(아이폰 · 안드로이드 앱 안)에서 녹음한 짧은 말을 글로 바꾼다.
 * Claude 에는 음성 입력이 없어서 읽어주기처럼 Gemini 를 쓴다(GEMINI_API_KEY).
 */
@Injectable()
export class SttService {
  private readonly logger = new Logger(SttService.name);
  private readonly key?: string;
  private readonly model: string;

  constructor(config: ConfigService) {
    this.key = config.get<string>('GEMINI_API_KEY') || undefined;
    this.model = config.get<string>('GEMINI_STT_MODEL') || 'gemini-2.5-flash';
  }

  get ready() {
    return !!this.key;
  }

  async transcribe(audio: string, mime: string, mode: 'wake' | 'cmd') {
    if (!this.key)
      throw new ServiceUnavailableException(
        '받아쓰기 키(GEMINI_API_KEY)가 없어요.',
      );
    if (!audio || audio.length > MAX_B64)
      throw new BadRequestException('녹음이 비었거나 너무 길어요.');
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-goog-api-key': this.key,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `이 한국어 음성을 받아 적어라. 받아 적은 글만 한 줄로 출력하고, 말이 없거나 잡음뿐이면 아무것도 출력하지 마라.\n${HINT[mode]}`,
                },
                { inlineData: { mimeType: mime || 'audio/wav', data: audio } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 200,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
        signal: AbortSignal.timeout(15_000),
      },
    ).catch((e: Error) => {
      throw new ServiceUnavailableException(`받아쓰기 실패: ${e.message}`);
    });
    if (!r.ok) {
      this.logger.warn(
        `Gemini STT ${r.status}: ${(await r.text()).slice(0, 200)}`,
      );
      throw new ServiceUnavailableException(`받아쓰기 실패 (${r.status})`);
    }
    const j = (await r.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = (j.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    return { text };
  }
}
