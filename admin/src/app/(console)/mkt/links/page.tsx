'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SkTable } from '@the-besir/ui';
import { MKT_PAGES, useMktStores } from '../common';
import { LinksTab } from '../links';
import { useSkin } from '@/design/skin';
import { MktSkN } from '../v2/mkt-ui';

/* 마케팅 > 매장 링크 (예전 마케팅 '매장 링크' 탭). 2차(?skin=n)는 마케팅 설정의 탭으로 옮겨서 그리로 넘긴다 */
export default function MktLinksPage() {
  const skin = useSkin();
  const rows = useMktStores();
  const router = useRouter();
  useEffect(() => {
    if (skin === 'n') router.replace(MKT_PAGES.links);
  }, [skin, router]);
  if (skin === 'n') return <MktSkN label="매장 링크를 불러오는 중" rows={8} />;
  return rows === null ? <SkTable rows={8} cols={5} /> : <LinksTab rows={rows} />;
}
