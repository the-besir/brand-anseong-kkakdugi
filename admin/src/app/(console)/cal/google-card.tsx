'use client';

import { useEffect, useState } from 'react';
import { SkBlock, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

interface CalChoice {
  id: string;
  name: string;
  writable: boolean;
  primary: boolean;
  matched: boolean;
}
export interface GStatus {
  canConnect: boolean;
  redirectUri: string;
  google: boolean;
  mode: 'oauth' | 'sa' | null;
  account: string | null;
  calendarId: string | null;
  calendars: CalChoice[];
  error: string | null;
}

/** 구글 로그인 화면으로 보낸다. 구글은 /cal/google 로 돌아온다 */
export async function goGoogle() {
  try {
    const { url } = await api<{ url: string }>('calendar/google/auth-url');
    window.location.href = url;
  } catch (e) {
    toast((e as Error).message);
  }
}

/** 구글 캘린더 연결: 구글 로그인으로 계정 연결 → 쓸 캘린더 (자동으로 고르고, 애매하면 여기서 고른다) */
export function GoogleCard({ onChange }: { onChange: () => void }) {
  const [s, setS] = useState<GStatus | null>(null);
  const [ready, setReady] = useState(false); // 첫 불러오기가 끝났는지 (실패하면 지금처럼 카드를 숨긴다)
  const [busy, setBusy] = useState(false);

  const load = () =>
    api<GStatus>('calendar/status')
      .then(setS)
      .catch((e: Error) => toast(e.message))
      .finally(() => setReady(true));
  useEffect(() => {
    void load();
  }, []);

  const run = async (f: () => Promise<GStatus>, msg: string) => {
    setBusy(true);
    try {
      setS(await f());
      toast(msg);
      onChange();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const choose = (id: string) =>
    run(() => api<GStatus>('calendar/google', { method: 'PUT', body: { id: id || null } }), id ? '이 캘린더를 쓸게요' : '자동으로 다시 골랐어요');
  const disconnect = () =>
    confirm('구글 캘린더 연결을 끊을까요? 이미 가져온 일정은 본사 콘솔에 남아요.') &&
    run(() => api<GStatus>('calendar/google', { method: 'DELETE' }), '연결을 끊었어요');

  if (!s)
    return ready ? null : (
      <div className="card" style={{ marginTop: 14 }}>
        <SkBlock lines={2} />
      </div>
    );
  const cur = s.calendars.find((c) => c.id === s.calendarId);
  const writable = s.calendars.filter((c) => c.writable).sort((a, b) => Number(b.matched) - Number(a.matched) || Number(b.primary) - Number(a.primary));

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>
        구글 캘린더 연결{' '}
        <span className={`tag ${!s.google ? '' : s.error ? 'red' : s.calendarId ? 'grn' : 'yel'}`}>
          {!s.google ? '연결 전' : s.error ? '연결 오류' : s.calendarId ? '연결됨' : '캘린더 고르기 필요'}
        </span>
      </h3>
      {!s.google ? (
        s.canConnect ? (
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="sm mut grow">
              본사 구글 계정으로 로그인하면 그 계정의 캘린더와 바로 맞춰져요. 브랜드 계정(예: 본사 지메일)으로 로그인하는 게 가장 간단해요.
            </span>
            <button className="btn pri" disabled={busy} onClick={goGoogle}>
              구글 계정 연결
            </button>
          </div>
        ) : (
          <div className="sm mut">서버에 구글 OAuth 클라이언트(GOOGLE_OAUTH_CLIENT_ID · SECRET)가 아직 없어요. 더비서에 요청해 주세요.</div>
        )
      ) : (
        <div className="col" style={{ gap: 8 }}>
          <div className="sm">
            {s.mode === 'oauth' ? '연결한 계정' : '서비스 계정'} <b>{s.account ?? '(알 수 없음)'}</b>
            {cur && (
              <>
                {' '}
                · 쓰는 캘린더 <b>{cur.name}</b>
              </>
            )}
            {!cur && s.calendarId && (
              <>
                {' '}
                · 쓰는 캘린더 <b>{s.calendarId}</b>
              </>
            )}
          </div>
          {s.error && <div className="note yel">{s.error}</div>}
          {s.mode === 'oauth' && (
            <div className="row wrap" style={{ gap: 8 }}>
              <select style={{ maxWidth: 360 }} disabled={busy} value={s.calendarId ?? ''} onChange={(e) => choose(e.target.value)}>
                <option value="">{s.calendarId ? '자동으로 다시 고르기' : '쓸 캘린더를 골라 주세요'}</option>
                {writable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.primary ? ' (이 계정 기본)' : ' (공유받음)'}
                    {c.matched ? ' · 브랜드' : ''}
                  </option>
                ))}
              </select>
              <span className="grow" />
              <button className="btn sm ghost" disabled={busy} onClick={goGoogle}>
                다른 계정으로 다시 연결
              </button>
              <button className="btn sm ghost" disabled={busy} onClick={disconnect}>
                연결 끊기
              </button>
            </div>
          )}
          {s.mode === 'sa' && s.canConnect && (
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="sm mut grow">지금은 예비 방식(서비스 계정)으로 붙어 있어요. 구글 계정으로 연결하면 그쪽을 써요.</span>
              <button className="btn pri" disabled={busy} onClick={goGoogle}>
                구글 계정 연결
              </button>
            </div>
          )}
          {s.mode === 'oauth' && !s.calendarId && (
            <div className="xs mut">
              브랜드 캘린더를 못 찾았어요. 이 계정이 브랜드 계정이 아니면, 브랜드 캘린더를 이 계정({s.account})에 &quot;일정 변경&quot; 권한으로 공유한 뒤 위 목록에서 골라 주세요.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
