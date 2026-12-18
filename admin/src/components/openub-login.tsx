'use client';

import { useEffect, useRef, useState } from 'react';
import { Modal, toast } from '@the-besir/ui';
import { api, useMe } from '@the-besir/web/client';

type St = { status: string; error: string | null; waitingCode: boolean; question: string | null };

/**
 * 오픈업 로그인: 맥미니에 가지 않고 휴대폰 인증번호로. 누르면 맥미니가 오픈업에 이름 · 휴대폰 번호로 인증번호를 요청하고,
 * 휴대폰(카톡 · 문자)으로 온 6자리를 여기 넣으면 맥미니가 받아 로그인한다. 오픈업 로그인은 8시간쯤 지나면 풀린다
 */
export function OpenubLogin({ label = '오픈업 로그인', className = 'btn sm' }: { label?: string; className?: string }) {
  const [open, setOpen] = useState(false);
  const op = useOperator();
  // 오픈업은 운영사(더비서) 계정이라 브랜드 직원에게는 버튼을 보이지 않는다
  if (!op) return null;
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        {label}
      </button>
      {open && <OpenubLoginModal onClose={() => setOpen(false)} />}
    </>
  );
}

function OpenubLoginModal({ onClose }: { onClose: () => void }) {
  const [job, setJob] = useState<string | null>(null);
  const [st, setSt] = useState<St | null>(null);
  const [err, setErr] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const alive = useRef(true);

  const start = () => {
    setErr('');
    setSt(null);
    setCode('');
    setSent(false);
    api<{ jobId: string }>('collector/openub/login', { body: {} })
      .then((r) => setJob(r.jobId))
      .catch((e: Error) => setErr(e.message));
  };
  useEffect(() => {
    start();
    return () => {
      alive.current = false;
    };
  }, []);

  // 몇 초마다 진행을 묻는다
  useEffect(() => {
    if (!job) return;
    let stop = false;
    const tick = async () => {
      while (!stop && alive.current) {
        const s = await api<St>(`collector/openub/login/${job}`).catch(() => null);
        if (s) {
          setSt(s);
          if (s.status === 'DONE') {
            toast('오픈업에 다시 로그인했어요.');
            onClose();
            return;
          }
          if (s.status === 'FAILED' || s.status === 'CANCELED') return setErr(s.error || '오픈업 로그인에 실패했어요');
          if (s.waitingCode) setSent(false);
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [job, onClose]);

  const send = async () => {
    try {
      await api(`collector/openub/login/${job}/code`, { body: { code } });
      setSent(true);
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const stage = err
    ? null
    : !st || st.status === 'QUEUED'
      ? '맥미니에 맡겼어요 · 차례를 기다리는 중…'
      : st.waitingCode && !sent
        ? null
        : sent
          ? '인증번호를 넣고 로그인을 확인하는 중…'
          : '맥미니가 오픈업에 인증번호를 요청하는 중…';

  return (
    <Modal
      title="오픈업 로그인"
      onClose={onClose}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>
            닫기
          </button>
          {err ? (
            <button className="btn pri" onClick={start}>
              다시 시도
            </button>
          ) : (
            st?.waitingCode &&
            !sent && (
              <button className="btn pri" disabled={code.replace(/\D/g, '').length !== 6} onClick={() => void send()}>
                로그인
              </button>
            )
          )}
        </>
      }
    >
      <div className="col" style={{ gap: 10 }}>
        <div className="sm mut">맥미니가 오픈업에 휴대폰 번호로 로그인해요. 휴대폰으로 온 인증번호만 넣으면 돼요.</div>
        {err ? (
          <div className="red sm">{err}</div>
        ) : stage ? (
          <div className="empty load">{stage}</div>
        ) : (
          <>
            <label htmlFor="ob-otp">{st?.question ?? '휴대폰으로 온 인증번호 6자리를 넣어 주세요'}</label>
            <input
              id="ob-otp"
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="6자리"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              onKeyDown={(e) => e.key === 'Enter' && code.length === 6 && void send()}
              style={{ fontSize: 20, letterSpacing: 6, textAlign: 'center' }}
            />
            <div className="xs mut">3분 안에 넣어 주세요. 시간이 지나면 다시 시도하면 돼요.</div>
          </>
        )}
      </div>
    </Modal>
  );
}

/** 운영사(더비서) 계정인지 */
export function useOperator() {
  const { me } = useMe();
  return me?.user.kind === 'OPERATOR';
}

/** 오픈업 로그인이 풀려 실패한 조회인지 (브랜드 직원에게는 안내만) */
export const openubExpired = (err: string) => /오픈업 로그인/.test(err);
