'use client';

import { Card, toast } from '@the-besir/ui';
import { inApp, testPush } from '@the-besir/web/client';
import { MeSub } from '../sub';

/** 마이페이지 › 알림 */
export default function MyNotifyPage() {
  return (
    <MeSub title="알림">
      <Card>
        {inApp() ? (
          <div className="row" style={{ gap: 10 }}>
            <span className="sm mut grow">이 휴대폰으로 시험 알림을 보내 잘 오는지 확인해요.</span>
            <button className="btn sm" onClick={() => void testPush().then(toast)}>
              알림 시험
            </button>
          </div>
        ) : (
          <div className="sm mut">알림은 휴대폰 앱으로 와요. 알림 시험은 앱의 이 화면에서 할 수 있어요.</div>
        )}
      </Card>
    </MeSub>
  );
}
