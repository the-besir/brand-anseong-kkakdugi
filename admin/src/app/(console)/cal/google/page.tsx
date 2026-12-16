'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { goGoogle } from '../google-card';

/** 구글 로그인에서 돌아오는 곳 (OAuth 리디렉션 URI = ADMIN_URL/cal/google) */
export default function GoogleReturnPage() {
  return (
    <Suspense>
      <GoogleReturn />
    </Suspense>
  );
}

function GoogleReturn() {
  const q = useSearchParams();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const once = useRef(false);

  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const code = q.get('code');
    const state = q.get('state');
    const e = q.get('error');
    if (e) return setErr(e === 'access_denied' ? '구글 연결을 취소했어요.' : `구글이 연결을 거절했어요 (${e}).`);
    if (!code || !state) return setErr('구글에서 받은 값이 없어요. 다시 연결해 주세요.');
    api<{ account: string | null; calendarId: string | null }>('calendar/google/connect', { method: 'POST', body: { code, state } })
      .then((s) => {
        toast(s.calendarId ? `${s.account ?? '구글 계정'} 캘린더와 연결했어요` : '연결했어요 · 쓸 캘린더를 골라 주세요', 4000);
        router.replace('/cal');
      })
      .catch((x: Error) => setErr(x.message));
  }, [q, router]);

  return (
    <div className="card" style={{ maxWidth: 520, margin: '40px auto', textAlign: 'center' }}>
      {err ? (
        <>
          <h3>구글 캘린더 연결</h3>
          <div className="sm" style={{ margin: '10px 0 16px' }}>
            {err}
          </div>
          <div className="row" style={{ gap: 8, justifyContent: 'center' }}>
            <button className="btn pri" onClick={goGoogle}>
              다시 연결
            </button>
            <button className="btn ghost" onClick={() => router.replace('/cal')}>
              캘린더로
            </button>
          </div>
        </>
      ) : (
        <div className="sm mut">구글 캘린더를 연결하는 중…</div>
      )}
    </div>
  );
}
