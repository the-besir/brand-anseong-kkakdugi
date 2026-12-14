'use client';

import { useEffect, useState } from 'react';
import { PasswordInput } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

interface StoreOption {
  id: string;
  name: string;
}

/** 로그인 정보 저장: 고른 매장만 이 기기에 둔다. PIN 은 브라우저 비밀번호 관리자에 맡긴다(매장 이름을 아이디로) */
const LAST_STORE = 'kk.slast';

/** 기존 점주앱 로그인: 매장 선택 + 본사가 발급한 PIN 6자리. PIN 이 없으면 발급 요청 */
export default function OwnerLoginPage() {
  const [stores, setStores] = useState<StoreOption[] | null>(null);
  const [storeId, setStoreId] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);
  const [reqOpen, setReqOpen] = useState(false);
  const [req, setReq] = useState({ name: '', phone: '' });
  const [reqState, setReqState] = useState<'idle' | 'sending' | 'sent'>('idle');

  useEffect(() => {
    api<StoreOption[]>('auth/owner/stores')
      .then((s) => {
        setStores(s);
        let last = '';
        try {
          last = localStorage.getItem(LAST_STORE) ?? '';
        } catch {}
        const saved = s.find((x) => x.id === last)?.id;
        setRemember(last !== '-'); // '-' 는 저장하지 않기로 고른 경우
        setStoreId(saved ?? s[0]?.id ?? '');
      })
      .catch(() => setStores([]));
  }, []);

  const login = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (busy || pin.length !== 6 || !storeId) return;
    setBusy(true);
    setError('');
    try {
      await api('session/login', { body: { storeId, pin } });
      try {
        if (remember) localStorage.setItem(LAST_STORE, storeId);
        else localStorage.setItem(LAST_STORE, '-');
      } catch {}
      window.location.href = '/order';
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  const requestPin = async () => {
    if (!req.name || req.phone.replace(/[^0-9]/g, '').length < 9) {
      setError('이름과 휴대폰 번호를 넣어 주세요.');
      return;
    }
    setReqState('sending');
    try {
      await api('auth/owner/pin-request', { body: { storeId, ...req } });
      setReqState('sent');
    } catch (e) {
      setError((e as Error).message);
      setReqState('idle');
    }
  };

  return (
    <div id="app">
      <div className="login card">
        <div className="brand">
          <img className="blogo" src="/logo-w.png" alt="안성깍두기" />
          <div>
            <b>안성깍두기 점주</b>
            <small>발주 · 본사 공지 · 요청</small>
          </div>
        </div>
        <form className="col" onSubmit={login}>
          <input type="text" autoComplete="username" value={stores?.find((x) => x.id === storeId)?.name ?? ''} readOnly hidden />
          <label htmlFor="ls">매장</label>
          <select id="ls" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            {!stores && <option>불러오는 중…</option>}
            {stores?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <label htmlFor="lp">PIN (숫자 6자리 · 본사 발급)</label>
          <PasswordInput
            id="lp"
            inputMode="numeric"
            maxLength={6}
            autoComplete="current-password"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
          />
          <label className="remember">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            로그인 정보 저장 (이 기기에서 매장 기억)
          </label>
          <button className="btn pri" type="submit" disabled={busy || pin.length !== 6 || !storeId}>
            {busy ? '확인 중…' : '들어가기'}
          </button>
          {error && <div className="red sm">{error}</div>}
          <div className="xs mut">발주 · 취소는 매일 오후 3시까지.</div>
        </form>
      </div>
      <div className="login card" style={{ marginTop: 12 }}>
        <div className="row">
          <b className="grow">PIN이 없거나 잊으셨나요?</b>
          {!reqOpen && (
            <button className="btn sm" onClick={() => setReqOpen(true)}>
              PIN 발급 요청
            </button>
          )}
        </div>
        {reqOpen && (
          <div>
            <div className="xs mut" style={{ margin: '6px 0' }}>
              위에서 매장을 고르고 이름과 휴대폰 번호를 남기면 본사가 확인 후 PIN을 보내 드려요.
            </div>
            <div className="col">
              <label>점주 이름</label>
              <input placeholder="예: 홍길동" value={req.name} onChange={(e) => setReq({ ...req, name: e.target.value })} />
              <label>휴대폰 번호</label>
              <input inputMode="tel" placeholder="010-0000-0000" value={req.phone} onChange={(e) => setReq({ ...req, phone: e.target.value })} />
              <button className="btn pri" onClick={requestPin} disabled={reqState !== 'idle'}>
                {reqState === 'sent' ? '요청했어요 · 본사에서 연락드려요' : reqState === 'sending' ? '보내는 중…' : '발급 요청 보내기'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
