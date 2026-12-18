'use client';

import Link from 'next/link';
import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { VoiceTab } from '../../ai/voice-tab';

/** 마이페이지 › 깍두기 › 음성 설정 (예전 AI 비서 › 음성 설정 탭) */
export default function MyVoicePage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <div className="col" style={{ gap: 14, maxWidth: 860 }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Link className="btn sm ghost" href="/me/ai">
          ← 깍두기
        </Link>
        <b style={{ fontSize: 18 }}>음성 설정</b>
      </div>
      {canSeeMenu(me.access, 'ai') ? <VoiceTab /> : <div className="empty">AI 비서 권한이 있어야 볼 수 있어요</div>}
    </div>
  );
}
