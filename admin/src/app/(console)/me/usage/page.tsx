'use client';

import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { UsageTab } from '../../ai/usage-tab';
import '../me-m.css';

/** 마이페이지 › 깍두기 › AI 사용량 (예전 AI 비서 › 사용량 탭). 관리자(더비서)만: 사이드바 'AI 사용량'(/aiuse)과 같은 화면 */
export default function MyUsagePage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <div className="col my-sub" style={{ gap: 14, maxWidth: 860 }}>
      {canSeeMenu(me.access, 'aiuse') ? <UsageTab /> : <div className="empty">관리자(더비서) 계정만 볼 수 있어요</div>}
    </div>
  );
}
