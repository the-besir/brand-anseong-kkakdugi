import {
  checkBundle,
  checkUpload,
  consultKey,
  effortOf,
  isStale,
  pickThread,
} from './consult-rules';

const f = (id: string) => ({
  id,
  key: `consult/x/${id}.pdf`,
  name: `${id}.pdf`,
  mime: 'application/pdf',
  size: 10,
});
const row = (
  id: string,
  status = 'DONE',
  files = [] as ReturnType<typeof f>[],
) => ({
  id,
  status,
  answer: status === 'DONE' ? 'a' : null,
  files,
});

describe('consult-rules', () => {
  it('consultKey 는 확장자만 남긴다', () => {
    expect(consultKey('가맹계약서 최종.PDF', '2026-12', 'abc')).toBe(
      'consult/2026-12/abc.pdf',
    );
    expect(consultKey('메모', '2026-12', 'abc')).toBe(
      'consult/2026-12/abc.bin',
    );
  });

  it('checkUpload: 종류 · 크기', () => {
    expect(checkUpload('application/pdf', 1000)).toBeNull();
    expect(checkUpload('image/heic', 1000)).toMatch(/만 올릴 수/);
    expect(checkUpload('image/jpeg', 19 * 1024 * 1024)).toMatch(/18MB/);
  });

  it('checkBundle: 6개 · 합계 18MB', () => {
    expect(
      checkBundle(Array<{ size: number }>(6).fill({ size: 1 })),
    ).toBeNull();
    expect(checkBundle(Array<{ size: number }>(7).fill({ size: 1 }))).toMatch(
      /6개/,
    );
    expect(
      checkBundle([{ size: 10 * 1024 * 1024 }, { size: 9 * 1024 * 1024 }]),
    ).toMatch(/합계/);
  });

  it('effortOf: 일반 · 기타만 medium', () => {
    expect(effortOf('일반')).toBe('medium');
    expect(effortOf('계약서 검토')).toBe('high');
  });

  it('pickThread: 지금 질문 앞의 끝난 대화 최근 4개를 오래된 순으로', () => {
    const rows = [
      row('now', 'RUNNING'),
      row('e'),
      row('d', 'FAILED'),
      row('c'),
      row('b'),
      row('a'),
      row('z'),
    ];
    const t = pickThread(rows, 'now', false);
    expect(t.history.map((r) => r.id)).toEqual(['a', 'b', 'c', 'e']);
    expect(t.reattach).toBeNull();
  });

  it('pickThread: 지금 첨부가 없으면 첨부 있는 가장 최근 대화를 다시 보여 준다', () => {
    const rows = [row('now', 'RUNNING'), row('b'), row('a', 'DONE', [f('x')])];
    expect(pickThread(rows, 'now', false).reattach).toBe('a');
    expect(pickThread(rows, 'now', true).reattach).toBeNull();
    // 첨부가 보내는 이전 대화(최근 4개) 밖에 있으면 다시 보여 주지 않는다
    const far = [
      row('now', 'RUNNING'),
      row('e'),
      row('d'),
      row('c'),
      row('b'),
      row('a', 'DONE', [f('x')]),
    ];
    expect(pickThread(far, 'now', false).reattach).toBeNull();
  });

  it('isStale: 10분', () => {
    const t0 = new Date(0);
    expect(isStale('RUNNING', t0, 11 * 60_000)).toBe(true);
    expect(isStale('RUNNING', t0, 9 * 60_000)).toBe(false);
  });
});
