'use client';

import { useMe } from '@the-besir/web/client';
import { AiSettingsCard } from '@/components/ai-settings-card';
import { canSeeMenu } from '@/lib/menus';
import { MeSub } from '../sub';

/** 마이페이지 › 깍두기 (AI 비서): 호출 켜기 · 음성 설정 · AI 사용량 */
export default function MyAiPage() {
  const { me } = useMe();
  if (!me) return null;
  return (
    <MeSub title="깍두기 (AI 비서)">
      {canSeeMenu(me.access, 'ai') ? <AiSettingsCard /> : <div className="empty">AI 비서 권한이 있어야 볼 수 있어요</div>}
    </MeSub>
  );
}
