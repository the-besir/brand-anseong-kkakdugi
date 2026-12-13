/**
 * 더비서 control 과 브랜드 server 사이 계약 (control 이 생기면 쓴다. DESIGN.md 9장).
 */
export interface OpsReport {
  brand: string;
  version: string;
  at: string;
  db: 'ok' | 'down';
  redis: 'ok' | 'down';
  agent: { name: string; lastSeenAt: string | null; status: string | null }[];
  routines: { key: string; lastRunAt: string | null; lastStatus: string | null }[];
  counts: { stores: number; pendingApprovals: number; failedJobs24h: number };
}
