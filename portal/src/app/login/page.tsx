'use client';

import { useEffect, useState } from 'react';
import { LoginShell, PasswordInput } from '@the-besir/ui';
import '@the-besir/ui/styles/tb-login.css';
import { api } from '@the-besir/web/client';
import { BRAND } from '@/lib/brand';
import { homeTab } from '@/lib/phase';

interface StoreOption {
  id: string;
  name: string;
}

/** 로그인 정보 저장: 아이디만 이 기기에 둔다. 비밀번호는 브라우저 비밀번호 관리자에 맡긴다 */
const LAST_ID = 'kk.olast';

/** 점주 로그인: 본사가 만들어 준 아이디 + 비밀번호. 계정이 없거나 비밀번호를 잊으면 계정 요청.
 * 화면은 본사와 같은 LoginShell (노을 통 배경 · 유리 카드, 2026-12-21) */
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
      window.location.href = `${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/${homeTab}`;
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
    <LoginShell
      logo={BRAND.logo}
      logoAlt={BRAND.name}
      title={
        <>
          안녕하세요,
          <br />
          점주님
        </>
      }
      desc="본사에서 받은 아이디로 들어와 발주하고 공지 · 요청을 확인해요."
      tags={['발주 · 배송', '매장 현황', '정산', '본사 공지', '본사에 요청']}
      caption={`${BRAND.name} 점주 · ${BRAND.company}`}
    >
      {!reqOpen ? (
        <form onSubmit={login}>
          <h2 className="tbl-t">점주 로그인</h2>
          <p className="tbl-st">발주 · 취소는 매일 오후 3시에 마감돼요.</p>
          <div className="tbl-fld">
            <label htmlFor="lu">아이디</label>
            <input
              id="lu"
              className="tbl-in"
              placeholder="아이디"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="tbl-fld">
            <label htmlFor="lp">비밀번호</label>
            <PasswordInput id="lp" placeholder="비밀번호" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <label className="tbl-check">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />이 기기에 아이디 저장
          </label>
          {error && (
            <p className="tbl-err" role="alert">
              {error}
            </p>
          )}
          <button className="tbl-btn" type="submit" disabled={busy || !username.trim() || !password}>
            {busy ? '확인 중…' : '들어가기'}
          </button>
          <p className="tbl-foot">
            계정이 없거나 비밀번호를 잊으셨나요?
            <button
              type="button"
              className="tbl-link"
              onClick={() => {
                setError('');
                setReqOpen(true);
              }}
            >
              계정 요청
            </button>
          </p>
        </form>
      ) : (
        <div>
          <div className="tbl-sec-h">
            <h2 className="tbl-t">계정 요청</h2>
            <button
              type="button"
              className="tbl-link"
              onClick={() => {
                setError('');
                setReqOpen(false);
              }}
            >
              로그인으로
            </button>
          </div>
          <p className="tbl-note">매장을 고르고 이름과 휴대폰 번호를 남기면 본사가 확인한 뒤 아이디와 임시 비밀번호를 보내 드려요.</p>
          <div className="tbl-fld">
            <label htmlFor="ls">매장</label>
            <select id="ls" className="tbl-in" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
              {!stores && <option>불러오는 중…</option>}
              {stores?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="tbl-fld">
            <label htmlFor="ln">점주 이름</label>
            <input id="ln" className="tbl-in" autoComplete="name" placeholder="예: 홍길동" value={req.name} onChange={(e) => setReq({ ...req, name: e.target.value })} />
          </div>
          <div className="tbl-fld">
            <label htmlFor="lt">휴대폰 번호</label>
            <input
              id="lt"
              className="tbl-in"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="010-0000-0000"
              value={req.phone}
              onChange={(e) => setReq({ ...req, phone: e.target.value })}
            />
          </div>
          {error && (
            <p className="tbl-err" role="alert">
              {error}
            </p>
          )}
          <button type="button" className="tbl-btn is-dark" onClick={requestAccount} disabled={reqState !== 'idle'}>
            {reqState === 'sent' ? '요청했어요 · 본사에서 연락드려요' : reqState === 'sending' ? '보내는 중…' : '발급 요청 보내기'}
          </button>
        </div>
      )}
    </LoginShell>
  );
}
