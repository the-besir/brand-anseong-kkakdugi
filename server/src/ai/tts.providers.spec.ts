import {
  geminiAudioToWav,
  geminiTtsBody,
  GeminiTts,
  googleTiersFor,
  googleVoiceName,
  ttsChars,
} from './tts.providers';

describe('Gemini 목소리', () => {
  it('3.x: 글은 그대로, 말투는 speech_metadata, 목소리는 voiceConfig.voice', () => {
    const b = geminiTtsBody('gemini-3.8-flash-tts', '안녕하세요', 'Autonoe');
    const part = b.contents[0].parts[0] as Record<string, unknown>;
    expect(part.text).toBe('안녕하세요');
    expect(part.speech_metadata).toEqual({ style: expect.any(String) });
    expect(b.generationConfig.speechConfig).toEqual({
      voiceConfig: { voice: 'Autonoe' },
    });
  });

  it('2.x: 예전 모양 (말투를 글 앞에, prebuiltVoiceConfig)', () => {
    const b = geminiTtsBody('gemini-2.5-flash-preview-tts', '네', 'Leda');
    expect(b.contents[0].parts[0].text).toMatch(/\n네$/);
    expect(b.generationConfig.speechConfig).toEqual({
      voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Leda' } },
    });
  });

  it('WAV 로 온 것은 그대로, PCM 이면 WAV 머리를 붙임', () => {
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(60)]);
    expect(geminiAudioToWav(wav.toString('base64'), 'audio/wav')).toEqual(wav);
    const pcm = Buffer.alloc(10);
    const out = geminiAudioToWav(
      pcm.toString('base64'),
      'audio/L16;rate=24000',
    );
    expect(out.length).toBe(54);
    expect(out.subarray(0, 4).toString()).toBe('RIFF');
  });

  it('옛 모델이 종료(404)되면 새 모델로 다시 부름', async () => {
    const calls: string[] = [];
    const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40)]);
    jest.spyOn(global, 'fetch').mockImplementation((url) => {
      const u =
        typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      calls.push(u);
      if (u.includes('2.5'))
        return Promise.resolve(
          new Response('model not found', { status: 404 }),
        );
      return Promise.resolve(
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      inlineData: {
                        data: wav.toString('base64'),
                        mimeType: 'audio/wav',
                      },
                    },
                  ],
                },
              },
            ],
          }),
        ),
      );
    });
    const out = await new GeminiTts('k', 'gemini-2.5-flash-preview-tts').speak(
      '네',
      'Autonoe',
    );
    expect(out).toEqual(wav);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toContain('gemini-3.8-flash-tts');
  });
});

describe('Google Cloud 목소리', () => {
  it('목소리 이름: WaveNet · Neural2 · Standard 는 여성 A · B, Chirp 3 HD 는 같은 이름', () => {
    expect(googleVoiceName('wavenet', 'Autonoe')).toBe('ko-KR-Wavenet-A');
    expect(googleVoiceName('neural2', 'Aoede')).toBe('ko-KR-Neural2-B');
    expect(googleVoiceName('standard', 'Leda')).toBe('ko-KR-Standard-B');
    expect(googleVoiceName('chirp3', 'Sulafat')).toBe(
      'ko-KR-Chirp3-HD-Sulafat',
    );
  });

  it('무료 범위 95% 에 닿으면 다음 종류로 (WaveNet → Neural2 → Chirp 3 HD → Standard)', () => {
    expect(googleTiersFor({}, 100)[0]).toBe('wavenet');
    expect(googleTiersFor({ wavenet: 3_799_950 }, 100)).toEqual([
      'neural2',
      'chirp3',
      'standard',
    ]);
    expect(
      googleTiersFor(
        { wavenet: 4e6, neural2: 1e6, chirp3: 1e6, standard: 4e6 },
        1,
      ),
    ).toEqual([]);
  });

  it('글자 수는 한글도 한 글자씩', () => {
    expect(ttsChars('안녕 하세요\n')).toBe(7);
  });
});
