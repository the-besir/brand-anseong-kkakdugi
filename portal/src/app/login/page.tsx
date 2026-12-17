'use client';

import { useEffect, useState } from 'react';
import { PasswordInput } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { homeTab } from '@/lib/phase';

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
      window.location.href = `/${homeTab}`;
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
      <main className="op-lwrap">
        <img className="blogo op-llogo" src="/logo-w.png" alt="안성깍두기" />
        <form className="login card op-lcard" onSubmit={login}>
          <header className="op-lhead">
            <h1>
              안녕하세요,
              <br />
              점주님 👋
            </h1>
            <p>본사에서 받은 아이디로 들어와 발주하고 공지 · 요청을 확인해요.</p>
          </header>
          <div className="op-field">
            <label htmlFor="lu">아이디</label>
            <input
              id="lu"
              placeholder="아이디"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="op-field">
            <label htmlFor="lp">비밀번호</label>
            <PasswordInput id="lp" placeholder="비밀번호" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <label className="remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            이 기기에 아이디 저장
          </label>
          {error && !reqOpen && (
            <div className="op-err" role="alert">
              {error}
            </div>
          )}
          {/* 휴대폰 앱처럼 들어가기 버튼은 화면 아래쪽 */}
          <div className="op-lfoot">
            <p className="op-lnote">발주 · 취소는 매일 오후 3시에 마감돼요.</p>
            <button className="btn acc op-submit" type="submit" disabled={busy || !username.trim() || !password}>
              {busy ? '확인 중…' : '들어가기'}
            </button>
          </div>
        </form>

        {!reqOpen ? (
          <div className="op-acct">
            <span>계정이 없거나 비밀번호를 잊으셨나요?</span>
            <button type="button" className="op-link" onClick={() => {
                setError('');
                setReqOpen(true);
              }}>
              계정 요청
            </button>
          </div>
        ) : (
          <div className="card op-lcard op-req">
            <div className="row">
              <b className="grow">계정 요청</b>
              <button type="button" className="op-link" onClick={() => {
                  setError('');
                  setReqOpen(false);
                }}>
                닫기
              </button>
            </div>
            <p className="op-lnote">매장을 고르고 이름과 휴대폰 번호를 남기면 본사가 확인한 뒤 아이디와 임시 비밀번호를 보내 드려요.</p>
            <div className="op-field">
              <label htmlFor="ls">매장</label>
              <select id="ls" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                {!stores && <option>불러오는 중…</option>}
                {stores?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="op-field">
              <label htmlFor="ln">점주 이름</label>
              <input id="ln" autoComplete="name" placeholder="예: 홍길동" value={req.name} onChange={(e) => setReq({ ...req, name: e.target.value })} />
            </div>
            <div className="op-field">
              <label htmlFor="lt">휴대폰 번호</label>
              <input id="lt" type="tel" inputMode="tel" autoComplete="tel" placeholder="010-0000-0000" value={req.phone} onChange={(e) => setReq({ ...req, phone: e.target.value })} />
            </div>
            {error && (
              <div className="op-err" role="alert">
                {error}
              </div>
            )}
            <button type="button" className="btn pri op-submit" onClick={requestAccount} disabled={reqState !== 'idle'}>
              {reqState === 'sent' ? '요청했어요 · 본사에서 연락드려요' : reqState === 'sending' ? '보내는 중…' : '발급 요청 보내기'}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
