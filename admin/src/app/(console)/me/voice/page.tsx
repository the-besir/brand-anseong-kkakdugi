'use client';

import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { VoiceTab } from '../../ai/voice-tab';
import '../me-m.css';

/** 마이페이지 › 깍두기 › 음성 설정 (예전 AI 비서 › 음성 설정 탭) */
export default function MyVoicePage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <div className="col my-sub" style={{ gap: 14, maxWidth: 860 }}>
      {canSeeMenu(me.access, 'ai') ? <VoiceTab /> : <div className="empty">AI 비서 권한이 있어야 볼 수 있어요</div>}
    </div>
  );
}
