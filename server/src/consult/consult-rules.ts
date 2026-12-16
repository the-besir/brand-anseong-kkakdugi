/**
 * 깍두기 상담의 순수 함수 (consult-rules.spec.ts).
 */
import {
  CONSULT_MAX_BYTES,
  CONSULT_MAX_FILES,
  CONSULT_MIMES,
} from '@the-besir/shared';

export interface StoredConsultFile {
  id: string;
  key: string;
  name: string;
  mime: string;
  size: number;
}

/** 비공개 저장소 키: consult/YYYY-MM/<무작위>.<확장자> */
export function consultKey(name: string, month: string, rand: string) {
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(name)?.[1] ?? 'bin').toLowerCase();
  return `consult/${month}/${rand}.${ext}`;
}

/** 올릴 파일 확인. 문제가 있으면 한국어 이유 */
export function checkUpload(mime: string, size: number): string | null {
  if (!(CONSULT_MIMES as readonly string[]).includes(mime))
    return '사진(PNG · JPG · WEBP · GIF) · PDF · 텍스트 파일만 올릴 수 있어요.';
  if (size > CONSULT_MAX_BYTES) return '파일 하나는 18MB까지 올릴 수 있어요.';
  if (size < 1) return '빈 파일이에요.';
  return null;
}

/** 한 질문에 붙인 첨부 묶음 확인 */
export function checkBundle(files: { size: number }[]): string | null {
  if (files.length > CONSULT_MAX_FILES)
    return `첨부는 ${CONSULT_MAX_FILES}개까지예요.`;
  if (files.reduce((a, f) => a + f.size, 0) > CONSULT_MAX_BYTES)
    return '첨부 합계가 18MB를 넘어요. 일부를 빼 주세요.';
  return null;
}

/** 법률 · 계약처럼 꼼꼼해야 하는 주제는 더 깊게 생각한다 */
export const effortOf = (topic: string): 'medium' | 'high' =>
  topic === '일반' || topic === '기타' ? 'medium' : 'high';

/** 이전 대화: 같은 주제의 끝난 것 최근 4개 (기존 앱은 메시지 8개 = 4쌍) */
export const HISTORY = 4;

/**
 * rows: 같은 주제, 최신순. 지금 질문(currentId)보다 앞의 끝난 대화를 오래된 순으로.
 * 첨부를 다시 보여 줄 대화는 첨부가 있는 가장 최근 것 하나 (지금 질문에 첨부가 없을 때만).
 */
export function pickThread<
  T extends {
    id: string;
    status: string;
    answer: string | null;
    files: StoredConsultFile[];
  },
>(rows: T[], currentId: string, currentHasFiles: boolean) {
  const i = rows.findIndex((r) => r.id === currentId);
  const before = (i < 0 ? rows : rows.slice(i + 1)).filter(
    (r) => r.status === 'DONE' && r.answer,
  );
  const recent = before.slice(0, HISTORY);
  const reattach = currentHasFiles
    ? null
    : (recent.find((r) => r.files.length)?.id ?? null);
  const history = [...recent].reverse();
  return { history, reattach };
}

/** 답이 끊긴 채 남은 것 (PDF 검토가 길어 10분) */
export const STALE_MS = 10 * 60_000;
export const isStale = (status: string, createdAt: Date, now = Date.now()) =>
  status === 'RUNNING' && now - createdAt.getTime() > STALE_MS;
