'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/** 인스타 로그인에서 돌아오는 곳 (Meta 앱 OAuth 리디렉션 URI = ADMIN_URL/mkt/ig-oauth) */
export default function IgOauthPage() {
  return (
    <Suspense>
      <IgReturn />
    </Suspense>
  );
}

function IgReturn() {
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
    if (e)
      return setErr(
        e === 'access_denied'
          ? '인스타 연결을 취소했어요.'
          : `인스타가 연결을 거절했어요 (${q.get('error_description') ?? e}).`,
      );
    if (!code || !state)
      return setErr('인스타에서 받은 값이 없어요. 다시 연결해 주세요.');
    api<{ username: string | null; message: string | null }>(
      'connections/ig-oauth/connect',
      { method: 'POST', body: { code, state } },
    )
      .then((a) => {
        toast(a.message ?? `@${a.username ?? ''} 연결했어요`, 4000);
        router.replace('/mkt/acct');
      })
      .catch((x: Error) => setErr(x.message));
  }, [q, router]);

  return (
    <div
      className="card"
      style={{ maxWidth: 520, margin: '40px auto', textAlign: 'center' }}
    >
      {err ? (
        <>
          <h3>인스타 연결</h3>
          <div className="sm" style={{ margin: '10px 0 16px' }}>
            {err}
          </div>
          <button
            className="btn pri"
            onClick={() => router.replace('/mkt/acct')}
          >
            계정 · 로그인으로
          </button>
        </>
      ) : (
        <div className="sm mut">인스타 계정을 연결하고 있어요</div>
      )}
    </div>
  );
}
