import { coolingOff, leadWarnings, nextAction } from './lead-rules';

describe('lead rules', () => {
  it('숙려 기간: 14일, 자문 받으면 7일', () => {
    expect(coolingOff('2026-12-01', false, '2026-12-10')).toEqual({
      okFrom: '2026-12-15',
      left: 5,
    });
    expect(coolingOff('2026-12-01', true, '2026-12-10')).toEqual({
      okFrom: '2026-12-08',
      left: 0,
    });
    expect(coolingOff(null, false, '2026-12-10')).toBeNull();
  });

  it('계약 단계 경고', () => {
    const base = { advised: false, contractedAt: null };
    expect(
      leadWarnings(
        { ...base, stage: 'CONTRACTED', disclosedAt: null },
        '2026-12-10',
      )[0],
    ).toContain('정보공개서 제공일이 없어요');
    expect(
      leadWarnings(
        {
          ...base,
          stage: 'CONTRACTED',
          disclosedAt: '2026-12-01',
          contractedAt: '2026-12-10',
        },
        '2026-12-20',
      )[0],
    ).toContain('위반 소지');
    expect(
      leadWarnings(
        {
          ...base,
          stage: 'CONTRACTED',
          disclosedAt: '2026-12-01',
          contractedAt: '2026-12-16',
        },
        '2026-12-20',
      ),
    ).toEqual([]);
    expect(
      leadWarnings(
        { ...base, stage: 'CONSULTING', disclosedAt: null },
        '2026-12-10',
      ),
    ).toEqual([]);
  });

  it('기존 문구 · 날짜 형식', () => {
    expect(
      leadWarnings(
        {
          advised: false,
          stage: 'CONTRACTED',
          disclosedAt: '2026-12-10',
          contractedAt: '2026-12-15',
        },
        '2026-12-20',
      )[0],
    ).toBe(
      '경고: 계약일이 숙려 기간(12/24(목)) 전이에요. 가맹사업법 위반 소지가 있어요',
    );
    expect(nextAction('DISCLOSED', '2026-12-01', false, '2026-12-20')).toBe(
      '계약 가능 (12/15(화)부터)',
    );
  });

  it('다음 할 일', () => {
    expect(nextAction('DISCLOSED', '2026-12-01', false, '2026-12-10')).toBe(
      '계약 · 가맹금 수령 가능까지 5일',
    );
    expect(nextAction('INQUIRY', null, false, '2026-12-10')).toBe(
      '첫 상담 일정 잡기',
    );
  });
});
