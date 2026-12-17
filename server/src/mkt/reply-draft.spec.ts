import { cleanDraft, draftInstructions, draftPromptInput } from './reply-draft';

describe('reply-draft', () => {
  it('따옴표 · 머리말을 벗긴다', () => {
    expect(
      cleanDraft('답글: "찾아주셔서 감사합니다! 또 뵐게요 😊"', 'nv'),
    ).toBe('찾아주셔서 감사합니다! 또 뵐게요 😊');
  });

  it('네이버는 15자 미만이면 버린다', () => {
    expect(cleanDraft('감사합니다!', 'nv')).toBeNull();
    expect(cleanDraft('감사합니다!', 'ig')).toBe('감사합니다!');
  });

  it('길면 문장 끝에서 자른다', () => {
    const long = '맛있게 드셔 주셔서 감사해요. '.repeat(30);
    const s = cleanDraft(long, 'ig')!;
    expect(s.length).toBeLessThanOrEqual(300);
    expect(s.endsWith('.')).toBe(true);
  });

  it('지시문 · 입력', () => {
    expect(draftInstructions('nv')).toContain('15자 이상');
    expect(draftInstructions('ig')).toContain('80자 이하');
    const j = JSON.parse(
      draftPromptInput({
        ch: 'nv',
        storeName: '안성깍두기 본점',
        tone: '따뜻하게',
        author: 'a',
        rating: 5,
        body: '맛있어요',
        recent: [],
      }),
    ) as Record<string, unknown>;
    expect(j.매장).toBe('안성깍두기 본점');
    expect(j.최근답글).toBeUndefined();
  });
});
