'use client';

import { SkTable } from '@the-besir/ui';
import { useMktStores } from '../common';
import { LinksTab } from '../links';

/* 마케팅 > 매장 링크 (예전 마케팅 '매장 링크' 탭) */
export default function MktLinksPage() {
  const rows = useMktStores();
  return rows === null ? <SkTable rows={8} cols={5} /> : <LinksTab rows={rows} />;
}
