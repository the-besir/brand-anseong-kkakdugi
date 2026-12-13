'use client';

import { usePathname, useRouter } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';

/**
 * 기존 점주앱 레이아웃: 폭 640px 한 단, 위에 매장 이름과 새로고침·로그아웃, 그 아래 고정 탭(.otabs).
 * 매장 이름·로그아웃은 1단계(점주 로그인)에서 연결한다.
 */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const seg = pathname.split('/')[1] as OwnerTabKey;
  const tab: OwnerTabKey = seg in OWNER_TABS ? seg : 'order';

  return (
    <div id="app">
      <div className="main" style={{ maxWidth: 640, margin: '0 auto' }}>
        <div className="row" style={{ marginBottom: 14 }}>
          <div className="brand" style={{ padding: 0 }}>
            <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
            <div>
              <b>매장</b>
              <small>안성깍두기 점주</small>
            </div>
          </div>
          <span className="grow" />
          <button className="btn sm ghost" onClick={() => location.reload()}>
            새로고침
          </button>
        </div>
        <div className="otabs">
          {(Object.keys(OWNER_TABS) as OwnerTabKey[]).map((k) => (
            <button
              key={k}
              className={tab === k ? 'on' : ''}
              onClick={() => {
                router.push(`/${k}`);
                window.scrollTo(0, 0);
              }}
            >
              {OWNER_TABS[k]}
            </button>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}
