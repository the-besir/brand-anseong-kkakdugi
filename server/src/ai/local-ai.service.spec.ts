import type { Job } from '@prisma/client';
import type { JobsService } from '../jobs/jobs.service';
import type { PrismaService } from '../prisma/prisma.service';
import { aiViaLocal, LocalAiService } from './local-ai.service';

const job = (o: Partial<Job>): Job =>
  ({
    id: 'j1',
    kind: 'ai.chat',
    params: { chatId: 'c1' },
    status: 'LEASED',
    worker: 'mac-ai',
    attempts: 1,
    maxAttempts: 1,
    ...o,
  }) as Job;

function setup(queue: Job[]) {
  const rows = new Map(queue.map((j) => [j.id, j]));
  const jobs = {
    lease: jest.fn(() => Promise.resolve(queue.shift() ?? null)),
    complete: jest.fn(() => Promise.resolve()),
    fail: jest.fn((_w: string, id: string, _e: string, retry: boolean) => {
      rows.get(id)!.status = retry ? 'QUEUED' : 'FAILED';
      return Promise.resolve();
    }),
    extend: jest.fn(() => Promise.resolve()),
    enqueue: jest.fn(() => Promise.resolve(job({}))),
  };
  const prisma = {
    job: {
      findUnique: jest.fn(({ where }: { where: { id: string } }) =>
        Promise.resolve(rows.get(where.id) ?? null),
      ),
      update: jest.fn(() => Promise.resolve()),
    },
    aiUsage: { create: jest.fn(() => Promise.resolve()) },
  };
  const svc = new LocalAiService(
    prisma as unknown as PrismaService,
    jobs as unknown as JobsService,
  );
  return { svc, jobs, prisma };
}

describe('LocalAiService', () => {
  it('AI_VIA=local 일 때만 맥미니로', () => {
    process.env.AI_VIA = 'Local ';
    expect(aiViaLocal()).toBe(true);
    process.env.AI_VIA = 'api';
    expect(aiViaLocal()).toBe(false);
    delete process.env.AI_VIA;
    expect(aiViaLocal()).toBe(false);
  });

  it('할 일 받기: 끊긴 일은 건너뛰고, 첨부 키는 작업자에게 주지 않는다', async () => {
    const { svc, jobs, prisma } = setup([
      job({ id: 'old' }),
      job({ id: 'new', params: { chatId: 'c2' } }),
    ]);
    svc.register('ai.chat', {
      build: (p) =>
        Promise.resolve(
          p.chatId === 'c1'
            ? null
            : {
                system: 's',
                prompt: 'q',
                files: [
                  { name: 'a.pdf', mime: 'application/pdf', key: 'consult/x' },
                ],
              },
        ),
      finish: () => Promise.resolve(),
    });
    const out = await svc.lease('mac-ai', 1);
    expect(jobs.complete).toHaveBeenCalledWith('mac-ai', 'old', {
      skipped: true,
    });
    expect(out).toHaveLength(1);
    expect(out[0].id).toBe('new');
    expect(out[0].files).toEqual([{ name: 'a.pdf', mime: 'application/pdf' }]);
    expect(JSON.stringify(out)).not.toContain('consult/x');
    expect(prisma.job.update).toHaveBeenCalled();
  });

  it('답 보내기: 저장하고 사용 기록을 local 로 남긴다', async () => {
    const { svc, jobs, prisma } = setup([job({})]);
    const finish = jest.fn(() => Promise.resolve({ status: 'DONE' }));
    svc.register('ai.chat', { build: () => Promise.resolve(null), finish });
    await svc.done('mac-ai', 'j1', {
      text: '답',
      model: 'claude-x',
      usage: { input: 3 },
    });
    expect(finish).toHaveBeenCalledWith(
      { chatId: 'c1' },
      expect.objectContaining({ text: '답' }),
    );
    expect(jobs.complete).toHaveBeenCalledWith('mac-ai', 'j1', {
      status: 'DONE',
      text: '답',
      model: 'claude-x',
    });
    expect(prisma.aiUsage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        executor: 'local',
        inputTokens: 3,
        task: 'ai.chat',
      }),
    });
  });

  it('실패: 다시 시도하면 화면은 그대로, 끝나면 failed 로 알린다', async () => {
    const { svc } = setup([job({ id: 'a' }), job({ id: 'b' })]);
    const failed = jest.fn(() => Promise.resolve());
    svc.register('ai.chat', {
      build: () => Promise.resolve(null),
      finish: () => Promise.resolve(),
      failed,
    });
    await svc.fail('mac-ai', 'a', '한도', true);
    expect(failed).not.toHaveBeenCalled();
    await svc.fail('mac-ai', 'b', '오류', false);
    expect(failed).toHaveBeenCalledWith({ chatId: 'c1' }, '오류');
  });

  it('남의 작업은 거절', async () => {
    const { svc } = setup([job({ worker: 'other' })]);
    svc.register('ai.chat', {
      build: () => Promise.resolve(null),
      finish: () => Promise.resolve(),
    });
    await expect(svc.done('mac-ai', 'j1', { text: 'x' })).rejects.toThrow(
      '맡은 작업이 아니에요',
    );
  });
});
