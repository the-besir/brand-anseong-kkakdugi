'use client';

import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { UsageTab } from '../ai/usage-tab';
import '../me/me-m.css';

/** 관리 › AI 사용량: 관리자(더비서 운영자)만 보는 메뉴 (HQ_OPERATOR_ONLY). 화면은 마이페이지 AI 사용량과 같다 */
export default function AiUsePage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <div className="col my-sub" style={{ gap: 14, maxWidth: 860 }}>
      {canSeeMenu(me.access, 'aiuse') ? <UsageTab /> : <div className="empty">관리자(더비서) 계정만 볼 수 있어요</div>}
    </div>
  );
}
