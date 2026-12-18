'use client';

import Link from 'next/link';
import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { UsageTab } from '../../ai/usage-tab';

/** 마이페이지 › 깍두기 › AI 사용량 (예전 AI 비서 › 사용량 탭) */
export default function MyUsagePage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <div className="col" style={{ gap: 14, maxWidth: 860 }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Link className="btn sm ghost" href="/me/ai">
          ← 깍두기
        </Link>
        <b style={{ fontSize: 18 }}>AI 사용량</b>
      </div>
      {canSeeMenu(me.access, 'ai') ? <UsageTab /> : <div className="empty">AI 비서 권한이 있어야 볼 수 있어요</div>}
    </div>
  );
}
