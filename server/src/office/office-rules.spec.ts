import {
  kstStamp,
  seatOfApproval,
  seatOfRoutine,
  statusOfApproval,
  summaryText,
  taskStatusOfRun,
} from './office-rules';

describe('office-rules', () => {
  it('루틴 · 승인을 팀 자리에 앉힌다', () => {
    expect(seatOfRoutine('pos.daily')).toEqual(['매출팀', '일 매출']);
    expect(seatOfRoutine('collector.reviews')).toEqual([
      '리뷰팀',
      '플레이스 리뷰',
    ]);
    expect(seatOfRoutine('모르는.루틴')).toEqual([
      'AI·홈페이지팀',
      '깍두기 AI',
    ]);
    expect(seatOfApproval('comment.reply', 'th')).toEqual([
      '리뷰팀',
      '스레드 댓글',
    ]);
  });
  it('상태를 화면 상태로', () => {
    expect(taskStatusOfRun('running')).toBe('working');
    expect(taskStatusOfRun('failed')).toBe('check');
    expect(taskStatusOfRun('partial')).toBe('done');
    expect(statusOfApproval('PENDING')).toEqual(['approval', 'wait']);
    expect(statusOfApproval('REJECTED')).toEqual(['cancel', 'cancel']);
    expect(statusOfApproval('EXECUTED')).toEqual(['done', 'ok']);
  });
  it('요약 · 시각', () => {
    expect(summaryText({ added: 3, list: [1], note: 'x' })).toBe(
      'added 3 · note x',
    );
    expect(summaryText(null)).toBe('');
    expect(kstStamp(new Date('2026-12-16T03:05:00Z'))).toBe('2026-12-16 12:05');
  });
});
