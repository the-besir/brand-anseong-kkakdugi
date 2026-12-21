'use client';

import { useRouter } from 'next/navigation';
import { SkForm } from '@the-besir/ui';
import { MKT_PAGES, useMktStores } from '../common';
import { PostTab } from '../post';
import { useSkin } from '@/design/skin';
import { PostN } from '../v2/post-n';

/* 마케팅 > 전 매장 게시물 (예전 마케팅 '전 매장 게시물' 탭) */
export default function MktPostPage() {
  const router = useRouter();
  const rows = useMktStores();
  const skin = useSkin();
  const go = (t: string) => router.push(MKT_PAGES[t] ?? `/mkt?tab=${t}`);
  if (skin === 'n') return rows === null ? <SkForm fields={6} /> : <PostN rows={rows} />;
  return rows === null ? <SkForm fields={6} /> : <PostTab rows={rows} onTab={go} />;
}
