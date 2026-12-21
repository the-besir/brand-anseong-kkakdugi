'use client';

import { SkTable } from '@the-besir/ui';
import { useMktStores } from '../common';
import { LinksTab } from '../links';
import { useSkin } from '@/design/skin';
import { MktSkN } from '../v2/mkt-ui';
import { LinksN } from '../v2/links-n';

/* 마케팅 > 매장 링크 (예전 마케팅 '매장 링크' 탭). 2차(?skin=n)는 v2/links-n.tsx */
export default function MktLinksPage() {
  const skin = useSkin();
  const rows = useMktStores();
  if (skin === 'n') return rows === null ? <MktSkN label="매장 링크를 불러오는 중" rows={8} /> : <LinksN rows={rows} />;
  return rows === null ? <SkTable rows={8} cols={5} /> : <LinksTab rows={rows} />;
}
