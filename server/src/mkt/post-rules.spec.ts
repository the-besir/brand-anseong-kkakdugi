import {
  mediaProblem,
  postStatusOf,
  publishError,
  tagCount,
  tagProblem,
} from './post-rules';

describe('publishError', () => {
  it('자주 나는 Meta 오류를 안내로 바꾼다', () => {
    expect(
      publishError('Meta 400: The aspect ratio is not supported.'),
    ).toMatch(/4:5/);
    expect(
      publishError('(#10) Requires instagram_content_publish permission'),
    ).toMatch(/권한/);
    expect(publishError('기타')).toBe('기타');
  });
});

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
  it('건너뛴 곳(연결 안 된 채널)은 빼고 보되, 전부 건너뛰면 실패', () => {
    expect(postStatusOf(['posted', 'skipped'])).toBe('DONE');
    expect(postStatusOf(['failed', 'skipped'])).toBe('FAILED');
    expect(postStatusOf(['skipped'])).toBe('FAILED');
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

describe('tagProblem', () => {
  it('해시태그 개수를 센다 (글 속 #은 띄어쓰기 뒤만)', () => {
    expect(tagCount('맛있어요\n\n#안성맛집 #쭈꾸미 #점심')).toBe(3);
    expect(tagCount('번호#1 이에요')).toBe(0);
  });
  it('인스타 게시물 · 릴스는 5개까지', () => {
    const five = '#a #b #c #d #e';
    expect(tagProblem('ig', five)).toBeNull();
    expect(tagProblem('reel', `${five} #f`, 'anseong')).toContain('@anseong');
    expect(tagProblem('ig', `${five} #f`)).toContain('5개까지');
  });
  it('스레드 · 스토리는 보지 않는다', () => {
    expect(tagProblem('th', '#a #b #c #d #e #f')).toBeNull();
    expect(tagProblem('story', '#a #b #c #d #e #f')).toBeNull();
  });
});
