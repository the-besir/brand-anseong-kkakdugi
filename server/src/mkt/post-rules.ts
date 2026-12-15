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
  const live = targets.filter((s) => s !== 'canceled');
  if (!live.length) return 'CANCELED';
  const ok = live.filter((s) => s === 'posted').length;
  if (ok === live.length) return 'DONE';
  return ok ? 'PARTIAL' : 'FAILED';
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
