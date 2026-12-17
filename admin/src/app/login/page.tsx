'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { PasswordInput } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/** 로그인 정보 저장: 이메일만 이 브라우저에 둔다. 비밀번호는 브라우저 비밀번호 관리자에 맡긴다 */
const SAVED_EMAIL = 'kk.admin.email';

/** 기존 본사앱 로그인 화면(왼쪽 소개 + 오른쪽 로그인 카드). 구글·연결 코드 로그인은 이메일 로그인으로 바꿨다 */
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
      window.location.href = next.startsWith('/') ? next : '/';
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <div className="orb" />
      <div className="auth-hero">
        <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
        <h1>
          본사 운영을
          <br />
          <em>AI 비서</em> 하나로
        </h1>
        <p>매출 · 메뉴 판매 · 발주 · 계약 · 리뷰와 SNS까지. 깍두기가 매일 챙기고 먼저 알려드려요.</p>
        <div className="auth-feat">
          <span>📈 실시간 매출</span>
          <span>🧾 정산 · 로열티</span>
          <span>⭐ 리뷰 관리</span>
          <span>📣 인스타 · 스레드 · 카카오</span>
          <span>🚚 물류 발주</span>
        </div>
      </div>
      <form className="login card" onSubmit={submit}>
        <h2>로그인</h2>
        <div className="lsub">안성깍두기 본사</div>
        <div className="brand">
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <div>
            <b>깍두기 비서</b>
            <small>안성깍두기 본사 · 주식회사 푸름에프엔비</small>
          </div>
        </div>
        <div className="col">
          <label htmlFor="em">이메일</label>
          <input id="em" type="email" placeholder="name@company.com" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label htmlFor="pw">비밀번호</label>
          <PasswordInput
            id="pw"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <label className="remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            로그인 정보 저장
          </label>
        </div>
        {/* 휴대폰에서는 로그인 버튼이 화면 아래쪽 (kk-ext.css .auth .lfoot) */}
        <div className="col lfoot">
          {error && <div className="red sm">{error}</div>}
          <button className="btn pri" style={{ width: '100%', marginTop: 8 }} disabled={busy}>
            {busy ? '확인 중…' : '로그인'}
          </button>
          <div className="xs mut">계정이 없으면 대표님께 요청해 주세요.</div>
        </div>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
