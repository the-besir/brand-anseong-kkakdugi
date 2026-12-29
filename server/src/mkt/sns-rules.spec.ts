import {
  asksHq,
  autoReplyAt,
  autoReplyDue,
  deltaSince,
  backlogReady,
  isQuestion,
  reviewAutoAt,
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

describe('autoReplyAt', () => {
  const w = new Date('2026-12-27T10:00:00Z');
  it('댓글이 달린 뒤 60 ~ 70분 사이, 같은 댓글은 늘 같은 시각', () => {
    const offs = Array.from({ length: 200 }, (_, i) => {
      const at = autoReplyAt(`c-${i}`, w);
      expect(autoReplyAt(`c-${i}`, w)).toBe(at);
      return (at - w.getTime()) / 60_000;
    });
    expect(Math.min(...offs)).toBeGreaterThanOrEqual(60);
    expect(Math.max(...offs)).toBeLessThanOrEqual(70);
    // 고르게 퍼진다
    expect(offs.filter((m) => m < 65).length).toBeGreaterThan(60);
    expect(offs.filter((m) => m >= 65).length).toBeGreaterThan(60);
  });
});

describe('autoReplyDue', () => {
  const w = new Date('2026-12-27T10:00:00Z');
  const at = autoReplyAt('x', w);
  it('정한 시각 전에는 안 단다', () => {
    expect(autoReplyDue('x', w, at - 1)).toBe(false);
    expect(autoReplyDue('x', w, at)).toBe(true);
  });
  it('3시간 넘게 늦으면 안 단다', () => {
    expect(autoReplyDue('x', w, at + 3 * 3600_000 + 1)).toBe(false);
  });
  it('켠 시각보다 먼저 달린 댓글은 안 단다', () => {
    expect(autoReplyDue('x', w, at, '2026-12-27T10:30:00Z')).toBe(false);
    expect(autoReplyDue('x', w, at, '2026-12-27T09:00:00Z')).toBe(true);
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

describe('reviewAutoAt', () => {
  const seen = new Date('2026-12-29T03:00:00Z');
  const r = {
    id: 'r1',
    firstSeenAt: seen,
    writtenAt: new Date('2026-12-29T00:00:00Z'),
  };
  const at = autoReplyAt('r1', seen);
  it('켠 뒤에 잡힌 리뷰는 처음 본 뒤 60 ~ 70분', () => {
    expect(reviewAutoAt(r, at, '2026-12-29T02:00:00Z')).toBe(at);
    expect(at - seen.getTime()).toBeGreaterThanOrEqual(60 * 60_000);
    expect(at - seen.getTime()).toBeLessThanOrEqual(70 * 60_000);
  });
  it('매장을 켜지 않았거나 켜기 전에 잡힌 리뷰는 대상이 아님', () => {
    expect(reviewAutoAt(r, at, null)).toBeNull();
    expect(reviewAutoAt(r, at, '2026-12-29T04:00:00Z')).toBeNull();
  });
  it('3일 넘은 리뷰 · 3시간 넘게 밀린 리뷰는 달지 않음', () => {
    const old = { ...r, writtenAt: new Date('2026-12-20T00:00:00Z') };
    expect(reviewAutoAt(old, at, '2026-12-29T02:00:00Z')).toBeNull();
    expect(
      reviewAutoAt(r, at + 3 * 3600_000 + 1, '2026-12-29T02:00:00Z'),
    ).toBeNull();
  });
});

describe('backlogReady', () => {
  const now = Date.parse('2026-12-29T12:00:00Z');
  it('처음이거나 20분이 지났으면 차례', () => {
    expect(backlogReady(null, now)).toBe(true);
    expect(backlogReady('2026-12-29T11:40:00Z', now)).toBe(true);
    expect(backlogReady('2026-12-29T11:41:00Z', now)).toBe(false);
  });
});
