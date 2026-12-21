'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LoginShell, PasswordInput } from '@the-besir/ui';
import '@the-besir/ui/styles/tb-login.css';
import { BRAND } from '@/design/brand';
import { api } from '@the-besir/web/client';

/** 로그인 정보 저장: 이메일만 이 브라우저에 둔다. 비밀번호는 브라우저 비밀번호 관리자에 맡긴다 */
const SAVED_EMAIL = 'kk.admin.email';

/** 본사 로그인: 노을 통 배경 위 왼쪽 소개 + 오른쪽 유리 카드 (LoginShell, 2026-12-21). 구글·연결 코드 로그인은 이메일 로그인으로 바꿨다 */
function LoginForm() {
  const next = useSearchParams().get('next') || '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SAVED_EMAIL);
      if (saved) {
        setEmail(saved);
        setRemember(true);
      }
    } catch {}
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('session/login', { body: { email, password } });
      try {
        if (remember) localStorage.setItem(SAVED_EMAIL, email.trim());
        else localStorage.removeItem(SAVED_EMAIL);
      } catch {}
      window.location.href = next.startsWith('/') ? next : `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/`;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const base = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
  return (
    <LoginShell
      logo={`${base}${BRAND.logo}`}
      logoAlt={BRAND.name}
      title={
        <>
          본사 운영을
          <br />
          AI 비서 하나로
        </>
      }
      desc="매출 · 메뉴 판매 · 발주 · 계약 · 리뷰와 SNS까지. 깍두기가 매일 챙기고 먼저 알려 드려요."
      tags={['실시간 매출', '정산 · 로열티', '리뷰 관리', '인스타 · 스레드 · 카카오', '물류 발주']}
      caption={`${BRAND.name} 본사 · ${BRAND.company}`}
    >
      <form onSubmit={submit}>
        <h2 className="tbl-t">본사 로그인</h2>
        <p className="tbl-st">본사에서 받은 이메일로 들어와요.</p>
        <div className="tbl-fld">
          <label htmlFor="em">이메일</label>
          <input
            id="em"
            className="tbl-in"
            type="email"
            placeholder="name@company.com"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        <div className="tbl-fld">
          <label htmlFor="pw">비밀번호</label>
          <PasswordInput id="pw" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        <label className="tbl-check">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          이메일 저장
        </label>
        {error && (
          <p className="tbl-err" role="alert">
            {error}
          </p>
        )}
        <button className="tbl-btn" disabled={busy}>
          {busy ? '확인 중…' : '로그인'}
        </button>
        <p className="tbl-foot">계정이 없으면 대표님께 요청해 주세요</p>
      </form>
    </LoginShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
