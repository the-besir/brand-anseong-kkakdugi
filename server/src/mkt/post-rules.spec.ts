import { mediaProblem, postStatusOf } from './post-rules';

describe('postStatusOf', () => {
  it('올릴 곳이 남아 있으면 그대로', () => {
    expect(postStatusOf(['posted', 'pending'])).toBeNull();
    expect(postStatusOf(['publishing'])).toBeNull();
  });
  it('모두 올라가면 완료, 일부만이면 일부 실패, 모두 실패면 실패', () => {
    expect(postStatusOf(['posted', 'posted'])).toBe('DONE');
    expect(postStatusOf(['posted', 'failed'])).toBe('PARTIAL');
    expect(postStatusOf(['failed', 'failed'])).toBe('FAILED');
  });
  it('취소된 곳은 빼고 본다', () => {
    expect(postStatusOf(['posted', 'canceled'])).toBe('DONE');
    expect(postStatusOf(['canceled'])).toBe('CANCELED');
  });
});

describe('mediaProblem', () => {
  it('채널마다 필요한 미디어를 확인한다', () => {
    expect(mediaProblem('ig', [])).toMatch(/사진/);
    expect(mediaProblem('ig', [{ slot: 'post', video: false }])).toBeNull();
    expect(mediaProblem('reel', [{ slot: 'reel', video: false }])).toMatch(
      /영상/,
    );
    expect(mediaProblem('th', [])).toBeNull();
  });
});
