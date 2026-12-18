'use client';

import { useEffect, useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { loadTpl } from '@/lib/kws';
import { canRecord, speechRec } from '@/lib/wake-audio';
import { VoiceEnroll } from '@/app/(console)/ai/voice-enroll';

/**
 * “깍두기야”로 부르기 설정: 깍두기 화면(부르면 뜨는 카드) 아래에 붙는 안내와, 누르면 뜨는 설정 창.
 * - 내 목소리 등록이 필요한 기기(앱 · 아이폰처럼 브라우저 받아쓰기가 없는 곳)에서 아직 등록 안 했으면 → 설정하기:
 *   음성 설정의 목소리 등록(“깍두기야” 5번)을 그 자리에서 하고, 끝나면 “깍두기야” 듣기를 켠다.
 * - 등록이 필요 없거나 이미 했는데 듣기가 꺼져 있으면 → 켜기.
 */
const EVT = 'kk:wake-setup';
type Need = 'enroll' | 'on' | null;

/** 지금 이 기기에서 할 일 */
export function wakeSetupNeed(on: boolean): Need {
  if (typeof window === 'undefined') return null;
  if (canRecord() && !speechRec() && !loadTpl()) return 'enroll';
  if (!on && (canRecord() || !!speechRec())) return 'on';
  return null;
}

export const openWakeSetup = () => window.dispatchEvent(new Event(EVT));

/** 깍두기 카드 아래 안내 한 줄. onGo: 깍두기 화면을 닫고 설정을 여는 쪽(wake.tsx)이 넘긴다 */
export function WakeSetupHint({ on, onGo }: { on: boolean; onGo: (need: 'enroll' | 'on') => void }) {
  const [need, setNeed] = useState<Need>(null);
  useEffect(() => setNeed(wakeSetupNeed(on)), [on]);
  if (!need) return null;
  return (
    <div className="wk-setup">
      <div className="wk-setup-tx">
        <b>🎙 “깍두기야”로 부르기</b>
        <span>
          {need === 'enroll'
            ? '내 목소리로 “깍두기야”를 5번 등록하면 화면을 누르지 않고 불러요.'
            : '켜 두면 화면을 누르지 않고 “깍두기야” 하고 불러요.'}
        </span>
      </div>
      <button className="btn sm pri" onClick={() => onGo(need)}>
        {need === 'enroll' ? '설정하기' : '켜기'}
      </button>
    </div>
  );
}

/** 목소리 등록 창. WakeLayer 에 한 번 둔다. 등록이 끝나면 onReady(듣기 켜기)를 부른다 */
export function WakeSetupSheet({ onReady }: { onReady: () => void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(EVT, on);
    return () => window.removeEventListener(EVT, on);
  }, []);
  if (!open) return null;
  return (
    <Modal title="“깍두기야”로 부르기 설정" onClose={() => setOpen(false)}>
      <div className="sm mut" style={{ lineHeight: 1.6 }}>
        조용한 곳에서 평소처럼 “깍두기야” 하고 5번 불러 주세요. 끝나면 바로 “깍두기야”를 듣기 시작해요. 다시 등록 · 알아듣는 정도는 마이페이지 › 깍두기 › 음성 설정에서 바꿀 수 있어요.
      </div>
      <VoiceEnroll
        auto
        onDone={(t) => {
          setOpen(false);
          onReady();
          toast(`등록했어요 (견본 ${t.tpls.length}개). 이제 “깍두기야” 하고 불러 보세요`, 4500);
        }}
      />
    </Modal>
  );
}
