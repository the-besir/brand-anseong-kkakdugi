import {
  clip,
  collectSources,
  isStale,
  pickHistory,
  prevMonth,
  screenHref,
} from './chat-rules';

const at = (min: number) =>
  new Date(Date.UTC(2026, 11, 17, 3, 0) + min * 60_000);
const row = (
  id: string,
  min: number,
  status = 'DONE',
  answer: string | null = 'a',
) => ({
  id,
  status,
  answer,
  createdAt: at(min),
});

describe('chat-rules', () => {
  it('prevMonth', () => {
    expect(prevMonth('2026-01')).toBe('2025-12');
    expect(prevMonth('2026-12')).toBe('2026-11');
  });

  it('screenHref', () => {
    expect(screenHref('dash')).toBe('/');
    expect(screenHref('sales', 'daily')).toBe('/sales?tab=daily');
  });

  it('clip 은 길 때만 자르고 알린다', () => {
    expect(clip('abc', 5)).toBe('abc');
    expect(clip('abcdef', 3)).toMatch(/^abc\n…\(결과가 길어/);
  });

  it('pickHistory: 지금 말 앞의 끝난 대화를 오래된 순으로', () => {
    // 최신순
    const rows = [
      row('now', 30, 'RUNNING', null),
      row('b', 20),
      row('f', 15, 'FAILED'),
      row('a', 10),
    ];
    expect(pickHistory(rows, 'now', at(31).getTime()).map((r) => r.id)).toEqual(
      ['a', 'b'],
    );
  });

  it('pickHistory: 30분 넘게 끊기면 거기까지', () => {
    const rows = [row('now', 100, 'RUNNING', null), row('b', 90), row('a', 10)];
    expect(
      pickHistory(rows, 'now', at(101).getTime()).map((r) => r.id),
    ).toEqual(['b']);
  });

  it('pickHistory: 지금 말보다 뒤에 보낸 것은 빼고, 최대 6개', () => {
    const rows = [
      row('later', 50),
      row('now', 40, 'RUNNING', null),
      ...[1, 2, 3, 4, 5, 6, 7].map((i) => row(`p${i}`, 40 - i)),
    ];
    const h = pickHistory(rows, 'now', at(51).getTime());
    expect(h.map((r) => r.id)).toEqual(['p6', 'p5', 'p4', 'p3', 'p2', 'p1']);
  });

  it('isStale: 5분 넘게 RUNNING 이면 끊긴 것', () => {
    expect(isStale('RUNNING', at(0), at(6).getTime())).toBe(true);
    expect(isStale('RUNNING', at(0), at(4).getTime())).toBe(false);
    expect(isStale('DONE', at(0), at(60).getTime())).toBe(false);
  });

  it('collectSources: 인용 먼저, 중복 · 이상한 주소 빼고', () => {
    const blocks = [
      {
        type: 'web_search_tool_result',
        content: [
          { type: 'web_search_result', title: 'A', url: 'https://a.kr' },
          { type: 'web_search_result', title: 'B', url: 'https://b.kr' },
        ],
      },
      {
        type: 'text',
        text: 'x',
        citations: [
          { title: 'B', url: 'https://b.kr' },
          { url: 'javascript:1' },
        ],
      },
      // 에러면 content 가 배열이 아니다
      {
        type: 'web_search_tool_result',
        content: { error_code: 'max_uses_exceeded' },
      },
    ];
    expect(collectSources(blocks)).toEqual([
      { title: 'B', url: 'https://b.kr' },
      { title: 'A', url: 'https://a.kr' },
    ]);
  });
});
