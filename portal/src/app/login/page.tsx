'use client';

import { useEffect, useState } from 'react';
import { PasswordInput } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

interface StoreOption {
  id: string;
  name: string;
}

/** 로그인 정보 저장: 아이디만 이 기기에 둔다. 비밀번호는 브라우저 비밀번호 관리자에 맡긴다 */
const LAST_ID = 'kk.olast';

/** 점주 로그인: 본사가 만들어 준 아이디 + 비밀번호. 계정이 없거나 비밀번호를 잊으면 계정 요청 */
export default function OwnerLoginPage() {
  const [stores, setStores] = useState<StoreOption[] | null>(null);
  const [storeId, setStoreId] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const [reqOpen, setReqOpen] = useState(false);
  const [req, setReq] = useState({ name: '', phone: '' });
  const [reqState, setReqState] = useState<'idle' | 'sending' | 'sent'>('idle');

  useEffect(() => {
    let last = '';
    try {
      last = localStorage.getItem(LAST_ID) ?? '';
    } catch {}
    setRemember(last !== '-'); // '-' 는 저장하지 않기로 고른 경우
    if (last !== '-') setUsername(last);
  }, []);

  // 계정 요청을 열 때만 매장 목록을 불러온다
  useEffect(() => {
    if (!reqOpen || stores) return;
    api<StoreOption[]>('auth/owner/stores')
      .then((s) => {
        setStores(s);
        setStoreId(s[0]?.id ?? '');
      })
      .catch(() => setStores([]));
  }, [reqOpen, stores]);

  const login = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const id = username.trim().toLowerCase();
    if (busy || !id || !password) return;
    setBusy(true);
    setError('');
    try {
      await api('session/login', { body: { username: id, password } });
      try {
        localStorage.setItem(LAST_ID, remember ? id : '-');
      } catch {}
      window.location.href = '/order';
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const requestAccount = async () => {
    if (!storeId || !req.name || req.phone.replace(/[^0-9]/g, '').length < 9) {
      setError('매장, 이름, 휴대폰 번호를 넣어 주세요.');
      return;
    }
    setReqState('sending');
    try {
      await api('auth/owner/account-request', { body: { storeId, ...req } });
      setReqState('sent');
    } catch (e) {
      setError((e as Error).message);
      setReqState('idle');
    }
  };

  return (
    <div id="app" className="op-login">
      <div className="login card">
        <div className="brand">
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <div>
            <b>안성깍두기 점주</b>
            <small>발주 · 본사 공지 · 요청</small>
          </div>
        </div>
        <form className="col" onSubmit={login}>
          <label htmlFor="lu">아이디</label>
          <input
            id="lu"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <label htmlFor="lp">비밀번호</label>
          <PasswordInput id="lp" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <label className="remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            로그인 정보 저장 (이 기기에서 아이디 기억)
          </label>
          <button className="btn pri" type="submit" disabled={busy || !username.trim() || !password}>
            {busy ? '확인 중…' : '들어가기'}
          </button>
          {error && <div className="red sm">{error}</div>}
          <div className="xs mut">발주 · 취소는 매일 오후 3시까지.</div>
        </form>
      </div>
      <div className="login card" style={{ marginTop: 12 }}>
        <div className="row op-acct">
          <b className="grow">계정이 없거나 비밀번호를 잊으셨나요?</b>
          {!reqOpen && (
            <button className="btn sm" onClick={() => setReqOpen(true)}>
              계정 요청
            </button>
          )}
        </div>
        {reqOpen && (
          <div>
            <div className="xs mut" style={{ margin: '6px 0' }}>
              매장을 고르고 이름과 휴대폰 번호를 남기면 본사가 확인 후 아이디와 임시 비밀번호를 보내 드려요.
            </div>
            <div className="col">
              <label htmlFor="ls">매장</label>
              <select id="ls" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                {!stores && <option>불러오는 중…</option>}
                {stores?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <label>점주 이름</label>
              <input placeholder="예: 홍길동" value={req.name} onChange={(e) => setReq({ ...req, name: e.target.value })} />
              <label>휴대폰 번호</label>
              <input inputMode="tel" placeholder="010-0000-0000" value={req.phone} onChange={(e) => setReq({ ...req, phone: e.target.value })} />
              <button className="btn pri" onClick={requestAccount} disabled={reqState !== 'idle'}>
                {reqState === 'sent' ? '요청했어요 · 본사에서 연락드려요' : reqState === 'sending' ? '보내는 중…' : '발급 요청 보내기'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
