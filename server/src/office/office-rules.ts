/**
 * AI 본사(오피스 화면, admin/public/office) 가 쓰는 팀 · 역할 배치.
 * 팀 이름은 오피스 화면 CONFIG.teams 와 같아야 한다 (화면이 이름으로 자리를 찾는다).
 */
export type Seat = [team: string, role: string];

const SNS = '네이버플레이스';
/** 루틴 → 자리 */
export function seatOfRoutine(key: string): Seat {
  if (key.startsWith('pos.')) return ['매출팀', '일 매출'];
  if (key === 'jette.orders' || key === 'order.cutoff')
    return ['매출팀', '발주 현황'];
  if (key === 'collector.reviews') return ['리뷰팀', '플레이스 리뷰'];
  if (key === 'collector.igComments') return ['리뷰팀', '인스타 댓글'];
  if (key === 'collector.stats') return ['SNS팀', SNS];
  if (key === 'sns.followers') return ['SNS팀', '스레드'];
  if (key.startsWith('sns.') || key === 'posts.publish')
    return ['SNS팀', '인스타그램'];
  if (
    key === 'royalty.ready' ||
    key === 'billing.overdue' ||
    key === 'contract.expiry'
  )
    return ['회계팀', '가맹 정산'];
  return ['AI·홈페이지팀', '깍두기 AI'];
}

/** 승인 종류 → 자리 */
export function seatOfApproval(kind: string, channel?: string): Seat {
  if (kind === 'review.reply') return ['리뷰팀', '플레이스 리뷰'];
  if (kind === 'comment.reply')
    return ['리뷰팀', channel === 'th' ? '스레드 댓글' : '인스타 댓글'];
  if (kind === 'post.publish') return ['디자인팀', 'SNS 이미지'];
  if (kind === 'jette.order') return ['매출팀', '발주 현황'];
  return ['AI·홈페이지팀', '깍두기 AI'];
}

/** 맥미니 작업 → 자리 (사람이 시킨 것만 따로 보여 준다) */
export function seatOfJob(kind: string): Seat {
  if (kind === 'naver.review-reply') return ['리뷰팀', '플레이스 리뷰'];
  if (kind === 'instagram.comment-reply') return ['리뷰팀', '인스타 댓글'];
  if (kind.startsWith('instagram.')) return ['SNS팀', '인스타그램'];
  return ['SNS팀', SNS];
}

/** 루틴 실행 상태 → 화면 상태 */
export function taskStatusOfRun(status: string) {
  if (status === 'running') return 'working';
  if (status === 'failed') return 'check';
  return 'done';
}

/** 승인 상태 → [과제 상태, 결재 상태] */
export function statusOfApproval(
  s: string,
): [task: string, approval: 'wait' | 'ok' | 'cancel'] {
  if (s === 'PENDING') return ['approval', 'wait'];
  if (s === 'REJECTED' || s === 'EXPIRED') return ['cancel', 'cancel'];
  if (s === 'FAILED') return ['check', 'ok'];
  // 승인됐고 실행(게시 · 등록) 대기 중
  if (s === 'APPROVED') return ['working', 'ok'];
  return ['done', 'ok'];
}

/** 실행 요약(JSON)을 한 줄 글로 */
export function summaryText(v: unknown, max = 300): string {
  if (v == null) return '';
  if (typeof v === 'string') return v.slice(0, max);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v !== 'object') return '';
  const parts = Object.entries(v as Record<string, unknown>)
    .filter(([, x]) => x != null && typeof x !== 'object')
    .map(([k, x]) => `${k} ${String(x)}`);
  return parts.join(' · ').slice(0, max);
}

/** 'YYYY-MM-DD HH:MM' (KST) */
export function kstStamp(d: Date | null | undefined) {
  if (!d) return '';
  const t = new Date(d.getTime() + 9 * 3600_000).toISOString();
  return `${t.slice(0, 10)} ${t.slice(11, 16)}`;
}

/** 업무 지시 · 코멘트 첨부 (OfficeTask.files · OfficeComment.files 에 저장하는 모양) */
export interface OfficeFile {
  id: string;
  key: string;
  name: string;
  mime: string;
  size: number;
}

/** 저장된 첨부 목록 읽기 (모양이 다른 값은 버린다) */
export function filesOf(v: unknown): OfficeFile[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const f = x as Partial<OfficeFile> | null;
    return f && typeof f.id === 'string' && typeof f.key === 'string'
      ? [
          {
            id: f.id,
            key: f.key,
            name: String(f.name ?? '파일'),
            mime: String(f.mime ?? ''),
            size: Number(f.size) || 0,
          },
        ]
      : [];
  });
}

/** 첨부 저장 경로: office/YYYY-MM/<무작위>.<확장자> (확장자는 파일 이름에서, 영문 · 숫자 8자까지) */
export function officeKey(name: string, month: string, rand: string) {
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? 'bin').toLowerCase();
  return `office/${month}/${rand}.${ext}`;
}
