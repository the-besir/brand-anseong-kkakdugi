import type { PostStatus } from '@prisma/client';

export type PostSlot = 'post' | 'reel' | 'story' | 'th';
export type PostChannel = 'ig' | 'reel' | 'story' | 'th';

/** 채널마다 쓰는 미디어 칸 */
export const SLOT_OF: Record<PostChannel, PostSlot> = {
  ig: 'post',
  reel: 'reel',
  story: 'story',
  th: 'th',
};

/** 올릴 곳(계정 × 채널)의 상태로 게시물 상태를 정한다. 아직 올릴 곳이 남아 있으면 null (그대로 둔다) */
export function postStatusOf(targets: string[]): PostStatus | null {
  if (targets.some((s) => s === 'pending' || s === 'publishing')) return null;
  // 취소 · 건너뜀(그 채널이 연결 안 된 계정)은 빼고 본다
  const live = targets.filter((s) => s !== 'canceled' && s !== 'skipped');
  if (!live.length)
    return targets.some((s) => s === 'skipped') ? 'FAILED' : 'CANCELED';
  const ok = live.filter((s) => s === 'posted').length;
  if (ok === live.length) return 'DONE';
  return ok ? 'PARTIAL' : 'FAILED';
}

/** Meta 오류 문장을 화면용 안내로 (모르는 오류는 그대로) */
export function publishError(msg: string): string {
  if (/aspect ratio/i.test(msg))
    return `사진 비율이 맞지 않아요. 인스타 게시물은 세로 4:5 ~ 가로 1.91:1 만 받아요. 사진을 다시 넣으면 비율을 자동으로 맞춰요 (${msg})`;
  if (/instagram_content_publish/.test(msg))
    return `토큰에 글 올리기 권한(instagram_content_publish)이 없어요. 권한을 넣어 토큰을 다시 받아 주세요 (${msg})`;
  return msg;
}

/** 채널에 필요한 미디어가 있는지. 문제가 있으면 안내 문구 */
export function mediaProblem(
  channel: PostChannel,
  media: { slot: string; video: boolean }[],
): string | null {
  const m = media.filter((x) => x.slot === SLOT_OF[channel]);
  if (channel === 'ig' && !m.length)
    return '인스타 게시물 칸에 사진을 넣어 주세요';
  if (channel === 'reel' && !m.some((x) => x.video))
    return '릴스 칸에 영상을 넣어 주세요';
  if (channel === 'story' && !m.length)
    return '스토리 칸에 사진이나 영상을 넣어 주세요';
  return null;
}

/** 인스타는 게시물 하나에 해시태그를 5개까지만 받는다 */
export const IG_TAG_MAX = 5;
export const tagCount = (caption: string) =>
  (String(caption ?? '').match(/(^|\s)#[^\s#]+/g) ?? []).length;
/** 인스타 글(게시물 · 릴스)의 해시태그가 너무 많으면 안내 문구 */
export function tagProblem(
  channel: PostChannel,
  caption: string,
  who = '',
): string | null {
  if (channel !== 'ig' && channel !== 'reel') return null;
  const n = tagCount(caption);
  if (n <= IG_TAG_MAX) return null;
  return `${who ? `@${who} ` : ''}인스타 글의 해시태그가 ${n}개예요. 인스타는 ${IG_TAG_MAX}개까지만 받아요`;
}
