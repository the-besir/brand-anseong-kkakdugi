import {
  asksHq,
  autoReplyAt,
  commentAutoDue,
  commentTargetOf,
  deltaSince,
  isQuestion,
  reviewAutoAt,
  reviewTargetOf,
} from './sns-rules';

describe('asksHq', () => {
  it('사실을 묻는 질문은 본사 확인', () => {
    expect(asksHq('주차 가능한가요?')).toBe(true);
    expect(asksHq('몇시까지 영업하나요')).toBe(true);
  });
  it('칭찬 · 일반 댓글은 아니다', () => {
    expect(asksHq('너무 맛있어요!')).toBe(false);
    expect(asksHq('또 갈게요?')).toBe(false);
  });
});

describe('deltaSince', () => {
  const s = [
    { date: '2026-12-01', v: 100 },
    { date: '2026-12-08', v: 110 },
  ];
  it('기준일 이전 마지막 값과 비교', () => {
    expect(deltaSince(s, 120, '2026-12-08')).toBe(10);
    expect(deltaSince(s, 120, '2026-12-05')).toBe(20);
  });
  it('값이 없으면 null', () => {
    expect(deltaSince(s, null, '2026-12-08')).toBeNull();
    expect(deltaSince(s, 120, '2026-11-01')).toBeNull();
  });
});

describe('isQuestion', () => {
  it('질문', () => {
    for (const s of [
      '주차 되나요',
      '몇시까지 해요?',
      '가격 얼마예요',
      '포장 가능한가요ㅎㅎ',
      '여기 어디에요',
      '언제 오픈해요~',
      '혹시 단체석 있나',
      '맛있겠죠',
      '배달도 되나여',
    ])
      expect([s, isQuestion(s)]).toEqual([s, true]);
  });
  it('질문이 아닌 댓글', () => {
    for (const s of [
      '너무 맛있어요!',
      '또 갈게요',
      '최고 👍',
      '사장님 친절하세요ㅎㅎ',
      '쭈꾸미 존맛',
      '다음에 가족이랑 올게요',
    ])
      expect([s, isQuestion(s)]).toEqual([s, false]);
  });
});

describe('자동 답글 시각 (가져오고 10분 뒤 첫 10분 칸)', () => {
  const got = new Date('2026-12-30T10:03:00Z');
  const min = 60_000;
  it('autoReplyAt: 가져오고 10분 뒤 이후 첫 10분 칸', () => {
    expect(new Date(autoReplyAt(got)).toISOString()).toBe(
      '2026-12-30T10:20:00.000Z',
    );
    expect(
      new Date(autoReplyAt(new Date('2026-12-30T10:00:00Z'))).toISOString(),
    ).toBe('2026-12-30T10:10:00.000Z');
  });
  it('commentAutoDue: 10분 전에는 안 달고, 3시간 늦어도 달고, 30일 넘으면 안 단다', () => {
    const g = new Date('2027-01-02T10:05:00Z');
    const w = new Date('2027-01-02T09:40:00Z');
    const since = '2026-12-30T09:00:00Z';
    expect(commentAutoDue(g, w, g.getTime() + 9 * min, since)).toBe(false);
    expect(commentAutoDue(g, w, g.getTime() + 10 * min, since)).toBe(true);
    expect(
      commentAutoDue(g, w, g.getTime() + 10 * min + 3 * 3600_000 + 1, since),
    ).toBe(true);
    expect(
      commentAutoDue(g, w, g.getTime() + 10 * min + 30 * 86_400_000 + 1, since),
    ).toBe(false);
  });
  it('commentAutoDue: 켜지 않았거나 2027-01-01(한국) 전에 달린 댓글은 안 단다', () => {
    const g = new Date('2027-01-02T10:05:00Z');
    const since = '2026-12-30T09:00:00Z';
    expect(
      commentAutoDue(
        g,
        new Date('2027-01-02T09:40:00Z'),
        g.getTime() + 10 * min,
        null,
      ),
    ).toBe(false);
    // 12/31 23:59 KST
    expect(
      commentAutoDue(
        g,
        new Date('2026-12-31T14:59:00Z'),
        g.getTime() + 10 * min,
        since,
      ),
    ).toBe(false);
    // 1/1 00:00 KST
    expect(
      commentAutoDue(
        g,
        new Date('2026-12-31T15:00:00Z'),
        g.getTime() + 10 * min,
        since,
      ),
    ).toBe(true);
    // 켠 시각보다 먼저 달렸어도 1/1 이후면 단다
    expect(
      commentAutoDue(
        g,
        new Date('2027-01-02T09:40:00Z'),
        g.getTime() + 10 * min,
        '2027-01-02T10:00:00Z',
      ),
    ).toBe(true);
  });
  it('reviewAutoAt: 2027-01-01 이후에 쓰인 30일 안 리뷰만', () => {
    const since = '2026-12-30T09:00:00Z';
    const g = new Date('2027-01-02T10:05:00Z');
    const now = g.getTime() + 30 * min;
    expect(
      reviewAutoAt(
        { firstSeenAt: g, writtenAt: new Date('2027-01-01T00:00:00Z') },
        now,
        since,
      ),
    ).toBe(autoReplyAt(g));
    expect(
      reviewAutoAt(
        { firstSeenAt: g, writtenAt: new Date('2026-12-31T00:00:00Z') },
        now,
        since,
      ),
    ).toBeNull();
    expect(
      reviewAutoAt({ firstSeenAt: g, writtenAt: null }, now, null),
    ).toBeNull();
    expect(reviewAutoAt({ firstSeenAt: g, writtenAt: null }, now, since)).toBe(
      autoReplyAt(g),
    );
    expect(
      reviewAutoAt(
        { firstSeenAt: g, writtenAt: new Date('2027-01-02T00:00:00Z') },
        g.getTime() + 31 * 86_400_000,
        since,
      ),
    ).toBeNull();
  });
  it('대상 값 정리', () => {
    expect(reviewTargetOf(5)).toBe(5);
    expect(reviewTargetOf(1)).toBe(1);
    expect(reviewTargetOf(3)).toBe(4);
    expect(commentTargetOf('pos')).toBe('pos');
    expect(commentTargetOf('x')).toBe('all');
  });
});
