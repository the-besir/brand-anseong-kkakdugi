'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';
import { api, logout, useMe } from '@the-besir/web/client';

/**
 * 기존 점주앱 레이아웃: 폭 640px 한 단, 위에 매장 이름과 새로고침·로그아웃, 그 아래 고정 탭(.otabs).
 */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { me } = useMe();
  const storeName = me?.stores.map((s) => s.name).join(' · ') ?? '';
  const seg = pathname.split('/')[1];
  const tab: OwnerTabKey | null = seg in OWNER_TABS ? (seg as OwnerTabKey) : seg === 'password' ? null : 'order';
  // 공지 탭 배지: 확인 · 응답 안 한 공지 수. 공지 · 요청 탭에서 바뀌면 kk:unread 로 알려 준다
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    api<{ unread: number }>('owner/notices/unread')
      .then((r) => setUnread(r.unread))
      .catch(() => {});
    const on = (e: Event) => setUnread((e as CustomEvent<number>).detail);
    window.addEventListener('kk:unread', on);
    return () => window.removeEventListener('kk:unread', on);
  }, []);

  return (
    <div id="app">
      <div className="main" style={{ maxWidth: 640, margin: '0 auto' }}>
        <div className="row" style={{ marginBottom: 14 }}>
          <div className="brand" style={{ padding: 0 }}>
            <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
            <div>
              <b>{storeName}</b>
              <small>안성깍두기 점주</small>
            </div>
          </div>
          <span className="grow" />
          <button className="btn sm ghost" onClick={() => location.reload()}>
            새로고침
          </button>
          <button className="btn sm ghost" onClick={() => router.push('/password')}>
            비밀번호
          </button>
          <button className="btn sm ghost" onClick={() => confirm('로그아웃할까요?') && void logout()}>
            로그아웃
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
              {k === 'notice' && unread > 0 && <i>{unread}</i>}
            </button>
          ))}
        </div>
        {children}
      </div>
    </div>
  );
}
