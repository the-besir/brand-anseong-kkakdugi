import { parseLabels, parseSummary, statsOf } from './review-analysis';

describe('review-analysis', () => {
  it('라벨: 모르는 값 · 범위 밖은 버리고 주제는 목록 안에서만', () => {
    const L = parseLabels(
      '결과: [{"i":0,"s":"mix","t":["맛","메뉴","없는주제"],"n":"주말 점심메뉴 없음"},{"i":1,"s":"good"},{"i":5,"s":"pos"},{"i":1,"s":"pos","t":[],"n":"무시"}]',
      2,
    );
    expect(L).toEqual([
      { i: 0, s: 'mix', t: ['맛', '메뉴'], n: '주말 점심메뉴 없음' },
      { i: 1, s: 'pos', t: [], n: null },
    ]);
    expect(parseLabels('모르겠어요', 3)).toEqual([]);
  });

  it('통계: 주제별 언급 · 불만', () => {
    const st = statsOf([
      { aiSent: 'pos', aiTopics: ['맛'] },
      { aiSent: 'mix', aiTopics: ['맛', '대기'] },
      { aiSent: 'neg', aiTopics: ['대기'] },
      { aiSent: null, aiTopics: [] },
    ]);
    expect(st).toMatchObject({ n: 3, pos: 1, mix: 1, neg: 1 });
    expect(st.topics).toEqual({ 맛: [2, 1], 대기: [2, 2] });
  });

  it('요약 읽기', () => {
    const s = parseSummary(
      '{"summary":"대체로 만족","praise":["양이 많음"],"complaints":[{"text":"대기가 김","n":3},"주차"],"actions":["대기 안내"]}',
    );
    expect(s).toEqual({
      summary: '대체로 만족',
      praise: ['양이 많음'],
      complaints: [
        { text: '대기가 김', n: 3 },
        { text: '주차', n: 0 },
      ],
      actions: ['대기 안내'],
    });
    expect(parseSummary('{"summary":""}')).toBeNull();
  });
});
