'use client';

import { useEffect, useState } from 'react';
import { LoginShell, PasswordInput } from '@the-besir/ui';
import '@the-besir/ui/styles/tb-login.css';
import { BRAND } from '@/lib/brand';
import { staffApi } from '@/lib/staff';

const LAST = 'kk.slast';

/** 직원(알바) 로그인: 휴대폰 번호 + 비밀번호 (본사 출/퇴근 관리 › 계정에서 만든 계정) */
export default function StaffLoginPage() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      setPhone(localStorage.getItem(LAST) ?? '');
    } catch {}
  }, []);

  const login = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const p = phone.replace(/[^0-9]/g, '');
    if (busy || !p || !password) return;
    setBusy(true);
    setError('');
    try {
      await staffApi('session/login', { body: { phone: p, password } });
      try {
        localStorage.setItem(LAST, p);
      } catch {}
      window.location.href = '/work';
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <LoginShell
      logo={BRAND.logo}
      logoAlt={BRAND.name}
      title={
        <>
          오늘도
          <br />
          수고 많으세요
        </>
      }
      desc="매장 근처에서 출근 · 퇴근을 누르고, 내 근무 기록과 예상 급여를 봐요."
      tags={['출근 · 퇴근', '내 근무 기록', '예상 급여']}
      caption={`${BRAND.name} 직원 · ${BRAND.company}`}
    >
      <form onSubmit={login}>
        <h2 className="tbl-t">직원 로그인</h2>
        <p className="tbl-st">매장에서 등록한 휴대폰 번호로 들어와요.</p>
        <div className="tbl-fld">
          <label htmlFor="sp">휴대폰 번호</label>
          <input
            id="sp"
            className="tbl-in"
            type="tel"
            inputMode="tel"
            autoComplete="username"
            placeholder="010-0000-0000"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </div>
        <div className="tbl-fld">
          <label htmlFor="sw">비밀번호</label>
          <PasswordInput id="sw" placeholder="비밀번호" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && (
          <p className="tbl-err" role="alert">
            {error}
          </p>
        )}
        <button className="tbl-btn" type="submit" disabled={busy || !phone.trim() || !password}>
          {busy ? '확인 중…' : '들어가기'}
        </button>
        <p className="tbl-foot">비밀번호를 모르면 매장 관리자에게 물어봐 주세요.</p>
      </form>
    </LoginShell>
  );
}
