/**
 * 읽어주기 목소리 비교. 키가 있는 공급자(Gemini · OpenAI)마다 같은 브리핑 문장을 WAV 로 만든다.
 *   pnpm --filter server tts:sample                 # 기본 목소리(Autonoe)
 *   pnpm --filter server tts:sample -- Aoede        # 다른 목소리
 * server/.env 의 GEMINI_API_KEY · OPENAI_API_KEY 를 쓴다. 파일은 임시 폴더에 남기고 경로를 보여 준다(macOS: afplay 로 듣기).
 */
import 'dotenv/config';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  GeminiTts,
  OpenAiTts,
  TTS_VOICES,
  type TtsProvider,
  type TtsVoice,
} from '../src/ai/tts.providers';

const SAMPLE = [
  '좋은 아침입니다, 대표님. 12월 15일 월요일, 오늘의 브랜드 브리핑입니다.',
  '매출: 어제 11개 매장 매출은 2,345만 원입니다. 가장 높은 매장은 안성본점 412만 원이에요.',
  '물류: 어제 발주는 9건, 총 486만 원이에요.',
].join('\n');

async function main() {
  const arg = process.argv.slice(2).find((a) => a !== '--');
  const voice = (arg && arg in TTS_VOICES ? arg : 'Autonoe') as TtsVoice;
  const e = process.env;
  const list: TtsProvider[] = [];
  if (e.GEMINI_API_KEY)
    list.push(new GeminiTts(e.GEMINI_API_KEY, e.GEMINI_TTS_MODEL || undefined));
  if (e.OPENAI_API_KEY)
    list.push(new OpenAiTts(e.OPENAI_API_KEY, e.OPENAI_TTS_MODEL || undefined));
  if (!list.length) {
    console.log(
      'server/.env 에 GEMINI_API_KEY 나 OPENAI_API_KEY 를 넣어 주세요.',
    );
    process.exit(1);
  }
  const dir = mkdtempSync(join(tmpdir(), 'kk-tts-'));
  for (const p of list) {
    const t0 = Date.now();
    try {
      const wav = await p.speak(SAMPLE, voice);
      const f = join(dir, `${p.key}-${voice}.wav`);
      writeFileSync(f, wav);
      console.log(
        `${p.key}: ${f} (${Date.now() - t0}ms, ${Math.round(wav.length / 1024)}KB)`,
      );
    } catch (err) {
      console.log(`${p.key}: 실패 ${(err as Error).message}`);
    }
  }
}

void main();
