import {
  breakOf,
  computePay,
  DEFAULT_PAY_CONFIG,
  distanceM,
  kstDay,
  mondayOf,
  nightMin,
  payRange,
  workMin,
  type PayPunch,
} from './pay';

/** 한국 시간 'YYYY-MM-DD HH:mm' → Date */
const k = (s: string) => new Date(`${s.replace(' ', 'T')}:00+09:00`);
const p = (
  day: string,
  a: string,
  b: string | null,
  breakMin: number | null = null,
): PayPunch => ({
  day,
  inAt: k(`${day} ${a}`),
  outAt: b ? k(b.includes('-') ? b : `${day} ${b}`) : null,
  breakMin,
});

describe('attend pay', () => {
  it('휴게: 4시간 30분 이상 30분, 9시간 이상 1시간, 넣은 값이 먼저', () => {
    expect(breakOf(240, null)).toBe(0);
    expect(breakOf(270, null)).toBe(30);
    expect(breakOf(540, null)).toBe(60);
    expect(breakOf(300, 0)).toBe(0);
    expect(workMin(p('2027-01-04', '10:00', '15:00'))).toBe(270);
    expect(workMin(p('2027-01-04', '10:00', null))).toBe(0);
  });

  it('야간: 22~06시 겹친 분 (자정 넘김 포함)', () => {
    expect(nightMin(p('2027-01-04', '18:00', '23:30'))).toBe(90);
    expect(nightMin(p('2027-01-04', '21:00', '2027-01-05 07:00'))).toBe(480);
    expect(nightMin(p('2027-01-04', '02:00', '05:00'))).toBe(180);
  });

  it('주 · 기간', () => {
    expect(mondayOf('2027-01-03')).toBe('2026-12-28'); // 일요일
    expect(mondayOf('2027-01-04')).toBe('2027-01-04');
    expect(payRange('2027-01')).toEqual({
      from: '2026-12-28',
      to: '2027-01-31',
    });
    expect(kstDay(new Date('2027-01-04T15:30:00Z'))).toBe('2027-01-05');
  });

  it('주휴: 주 15시간 이상이면 (시간/40)×8시간, 안 끝난 주는 빼고, 5인 미만은 가산 없음', () => {
    // 1/4(월)~1/8(금) 하루 4시간 = 20시간 → 주휴 4시간
    const ps = ['04', '05', '06', '07', '08'].map((d) =>
      p(`2027-01-${d}`, '10:00', '14:00'),
    );
    const r = computePay({
      month: '2027-01',
      punches: ps,
      wage: 10000,
      tax: 'none',
      fivePlus: false,
      today: '2027-02-01',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(r.minutes).toBe(1200);
    expect(r.base).toBe(200000);
    expect(r.juhu).toBe(40000);
    expect(r.overtime).toBe(0);
    expect(r.gross).toBe(240000);
    // 그 주가 아직 안 끝났으면(오늘이 일요일 이전) 주휴 없음
    const r2 = computePay({
      month: '2027-01',
      punches: ps,
      wage: 10000,
      tax: 'none',
      fivePlus: false,
      today: '2027-01-09',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(r2.juhu).toBe(0);
    expect(r2.weeks.find((w) => w.from === '2027-01-04')?.pending).toBe(true);
  });

  it('15시간 미만은 주휴 없음, 달을 걸친 주는 일요일이 있는 달에', () => {
    const ps = [
      p('2026-12-30', '10:00', '14:00'),
      p('2026-12-31', '10:00', '14:00'),
      p('2027-01-02', '10:00', '18:00', 0),
    ];
    // 12/28 주: 4+4+8 = 16시간, 일요일 1/3 → 1월 주휴
    const jan = computePay({
      month: '2027-01',
      punches: ps,
      wage: 10000,
      tax: 'none',
      fivePlus: false,
      today: '2027-02-01',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(jan.minutes).toBe(480); // 1월 근무는 1/2 하루
    expect(jan.juhu).toBe(32000); // 16/40×8 = 3.2시간
    const short = computePay({
      month: '2027-01',
      punches: ps.slice(0, 2),
      wage: 10000,
      tax: 'none',
      fivePlus: false,
      today: '2027-02-01',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(short.juhu).toBe(0);
  });

  it('5인 이상: 하루 8시간 넘는 몫 · 야간 0.5배 더, 주휴는 40시간까지만', () => {
    // 하루 10시간(휴게 1시간 따로) × 5일 = 50시간, 하루 2시간씩 연장
    const ps = ['04', '05', '06', '07', '08'].map((d) =>
      p(`2027-01-${d}`, '12:00', '23:00', 60),
    );
    const r = computePay({
      month: '2027-01',
      punches: ps,
      wage: 10000,
      tax: 'none',
      fivePlus: true,
      today: '2027-02-01',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(r.minutes).toBe(3000);
    expect(r.overtime).toBe(50000); // 10시간 × 0.5 × 1만
    expect(r.night).toBe(25000); // 하루 1시간 × 5 × 0.5 × 1만
    expect(r.juhu).toBe(80000);
  });

  it('공제: 3.3% · 4대보험 · 최저임금 경고', () => {
    const ps = [p('2027-01-04', '10:00', '14:00')];
    const r = computePay({
      month: '2027-01',
      punches: ps,
      wage: 10000,
      tax: 'biz33',
      fivePlus: false,
      today: '2027-02-01',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(r.deduct.income).toBe(1200);
    expect(r.deduct.local).toBe(120);
    expect(r.net).toBe(40000 - 1320);
    expect(r.belowMin).toBe(true);
    const i = computePay({
      month: '2027-01',
      punches: ps,
      wage: 20000,
      tax: 'ins4',
      fivePlus: false,
      today: '2027-02-01',
      config: DEFAULT_PAY_CONFIG,
    });
    expect(i.deduct.pension).toBe(3800);
    expect(i.deduct.employ).toBe(720);
    expect(i.deduct.total).toBe(
      i.deduct.pension + i.deduct.health + i.deduct.care + i.deduct.employ,
    );
    expect(i.belowMin).toBe(false);
  });

  it('거리', () => {
    const a = { lat: 37.5665, lng: 126.978 };
    expect(distanceM(a, a)).toBe(0);
    const d = distanceM(a, { lat: 37.5674, lng: 126.978 });
    expect(d).toBeGreaterThan(95);
    expect(d).toBeLessThan(105);
  });
});
