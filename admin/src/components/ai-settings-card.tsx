'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { canSeeMenu } from '@/lib/menus';
import { useWake, wakeAvailable, wakeOn, wakeToggle } from '@/components/wake';

/** 설정(/me) › 깍두기: “깍두기야” 호출 켜기 · 음성 설정 · AI 사용량(관리자만) (AI 비서 화면은 대화만) */
export function AiSettingsCard() {
  useWake();
  const { me } = useMe();
  const [can, setCan] = useState(false);
  useEffect(() => setCan(wakeAvailable()), []);
  const on = can && wakeOn();
  return (
    <Card title="깍두기 (AI 비서)">
      <div className="col" style={{ gap: 12 }}>
        {can && (
          <div className="row" style={{ gap: 10 }}>
            <div className="grow col" style={{ gap: 2 }}>
              <span className="sm">“깍두기야”로 부르기</span>
              <span className="xs mut">{on ? '켜져 있어요 · “깍두기야” 하고 부르면 바로 대답해요' : '꺼져 있어요 · 켜면 이 기기에서 “깍두기야”를 들어요'}</span>
            </div>
            <button className={`sw2 ${on ? 'on' : ''}`} aria-label="깍두기 호출 켜기/끄기" onClick={wakeToggle} />
          </div>
        )}
        <Link className="setrow" href="/me/voice">
          <span className="grow col" style={{ gap: 2 }}>
            <span className="sm">음성 설정</span>
            <span className="xs mut">내 목소리 등록 · 읽어주는 목소리 · 알아듣는 정도 · 보정 사전</span>
          </span>
          <span className="mut">›</span>
        </Link>
{canSeeMenu(me?.access, 'aiuse') && (
        <Link className="setrow" href="/me/usage">
          <span className="grow col" style={{ gap: 2 }}>
            <span className="sm">AI 사용량</span>
            <span className="xs mut">맥미니 AI · 읽어주기 목소리 사용량과 예상 비용</span>
          </span>
          <span className="mut">›</span>
        </Link>
        )}
      </div>
    </Card>
  );
}
