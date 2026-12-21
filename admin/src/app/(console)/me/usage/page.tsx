'use client';

import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { UsageTab } from '../../ai/usage-tab';
import '../me-m.css';

/** 마이페이지 › 깍두기 › AI 사용량 (예전 AI 비서 › 사용량 탭) */
export default function MyUsagePage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <div className="col my-sub" style={{ gap: 14, maxWidth: 860 }}>
      {canSeeMenu(me.access, 'ai') ? <UsageTab /> : <div className="empty">AI 비서 권한이 있어야 볼 수 있어요</div>}
    </div>
  );
}
