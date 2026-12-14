'use client';

import { useState } from 'react';
import { PasswordInput, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

/** 내 비밀번호 바꾸기. 본사가 준 임시 비밀번호를 점주가 직접 바꾼다 */
export default function OwnerPasswordPage() {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (f.next !== f.again) return toast('새 비밀번호가 서로 달라요.');
    setBusy(true);
    try {
      await api('auth/password', { body: { current: f.current, next: f.next } });
      setF({ current: '', next: '', again: '' });
      toast('비밀번호를 바꿨어요.');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card col" onSubmit={save}>
      <b>비밀번호 바꾸기</b>
      <label htmlFor="pc">지금 비밀번호</label>
      <PasswordInput id="pc" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
      <label htmlFor="pn">새 비밀번호 (6자 이상)</label>
      <PasswordInput id="pn" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
      <label htmlFor="pa">새 비밀번호 한 번 더</label>
      <PasswordInput id="pa" autoComplete="new-password" value={f.again} onChange={(e) => setF({ ...f, again: e.target.value })} />
      <button className="btn pri" type="submit" disabled={busy || !f.current || f.next.length < 6}>
        {busy ? '바꾸는 중…' : '바꾸기'}
      </button>
    </form>
  );
}
