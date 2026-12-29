'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';

export type MacKind = 'naver_place' | 'instagram';

/** 로그인 중 네이버가 요구한 추가 인증 (수집기가 맥미니 화면을 찍어 올린다) */
export type MacChallenge = {
  type: 'approve' | 'code' | 'captcha';
  image: string | null;
  message: string | null;
  expiresAt: string;
};

type LoginSt = {
  status: string;
  error: string | null;
  result: { already?: boolean } | null;
  challenge?: MacChallenge | null;
  answered?: boolean;
};

/**
 * '맥미니에서 로그인': 저장된 계정으로 맥미니 브라우저에 로그인시키고 끝날 때까지 지켜본다.
 * 네이버가 보안 확인(자동입력 방지 문자 · 휴대폰 승인)을 띄우면 그 화면을 여기로 받아, 맥미니에 가지 않고 이 화면에서 답한다
 */
export function useMacLogin(scope: string, kind: MacKind, onDone: () => void) {
  const [msg, setMsg] = useState('');
  const [run, setRun] = useState(false);
  const [job, setJob] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<MacChallenge | null>(null);
  const [answered, setAnswered] = useState(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const start = async (manual = false) => {
    setRun(true);
    setChallenge(null);
    setAnswered(false);
    setMsg(
      manual
        ? '맥미니에 로그인 창을 열어요. 20초 안에 떠요. 화면 공유로 맥미니에 들어가 직접 로그인해 주세요 (로그인 상태 유지 체크)'
        : '맥미니에 요청했어요. 20초 안에 시작해요',
    );
    try {
      const { jobId } = await api<{ jobId: string }>('collector/login', { method: 'POST', body: { scope, kind, manual } });
      setJob(jobId);
      // 보안 확인 답을 기다리는 시간(4분)까지 넉넉히: 2초 × 180 = 6분
      for (let i = 0; i < 180 && alive.current; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        const j = await api<LoginSt>(`collector/login/${jobId}`).catch(() => null);
        if (!j) continue;
        if (j.status === 'DONE') {
          toast(j.result?.already ? '이미 로그인돼 있어요' : '맥미니 로그인 완료');
          setMsg('');
          break;
        }
        if (j.status === 'FAILED' || j.status === 'CANCELED') {
          setMsg(j.error ?? '로그인하지 못했어요');
          break;
        }
        setChallenge(j.challenge ?? null);
        setAnswered(!!j.answered);
        if (j.status !== 'QUEUED' && !manual)
          setMsg(
            j.challenge
              ? ''
              : j.answered
                ? '답을 넣었어요. 맥미니가 네이버에 넣고 확인하는 중이에요'
                : kind === 'instagram'
                  ? '로그인 중이에요 (4분 안에). 인스타가 보안 코드(문자 · 이메일)나 본인 확인을 요구하면, 맥미니 화면을 화면 공유로 열어 코드를 넣어 주세요'
                  : '로그인 중이에요 (4분 안에). 네이버가 보안 확인을 요구하면 여기에 문제가 떠요',
          );
      }
    } catch (e) {
      setMsg((e as Error).message);
    }
    setChallenge(null);
    setAnswered(false);
    setJob(null);
    setRun(false);
    onDone();
  };

  /** 보안 확인 답을 맥미니에 전한다 */
  const answer = async (a: string) => {
    if (!job) return false;
    try {
      await api(`collector/login/${job}/challenge`, { method: 'POST', body: { answer: a } });
      setChallenge(null);
      setAnswered(true);
      setMsg('답을 넣었어요. 맥미니가 네이버에 넣고 확인하는 중이에요');
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  };

  return { run, msg, challenge, answered, start, answer };
}

/** 남은 시간 (분:초) */
function useLeft(until: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.round((Date.parse(until) - now) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * 네이버 보안 확인 상자: 휴대폰 승인이면 안내만, 자동입력 방지 문자면 그림 · 질문 · 답 칸.
 * 우리가 대신 풀지 않는다: 사람이 본 그림에 사람이 답한다
 */
export function MacChallengeBox({ c, onAnswer, n }: { c: MacChallenge; onAnswer: (a: string) => Promise<boolean>; n?: boolean }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(false);
  const left = useLeft(c.expiresAt);
  // 틀려서 새 문제가 오면 칸을 비운다
  useEffect(() => setV(''), [c.expiresAt]);
  const send = async () => {
    if (!v.trim() || busy) return;
    setBusy(true);
    if (await onAnswer(v.trim())) setV('');
    setBusy(false);
  };
  const btn = n ? 'tb-btn' : 'btn sm pri';
  const input = n ? 'tb-in' : '';
  const cap = n ? 'tb-mka-cap' : 'xs mut';
  return (
    <div
      role="group"
      aria-label="네이버 보안 확인"
      style={{ marginTop: 8, padding: 12, border: '1px solid var(--line, #e5e5e5)', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}
    >
      <b>{c.type === 'approve' ? '휴대폰에서 로그인을 승인해 주세요' : c.type === 'code' ? '인증번호를 넣어 주세요' : '네이버 보안 확인이에요'}</b>
      {c.message ? <div style={{ fontWeight: c.type === 'captcha' ? 600 : 400 }}>{c.message}</div> : null}
      {c.image ? (
        <button
          type="button"
          onClick={() => setBig((b) => !b)}
          title={big ? '작게 보기' : '크게 보기'}
          style={{ padding: 0, border: 0, background: 'none', cursor: 'zoom-in', textAlign: 'left' }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 맥미니가 찍어 올린 data: 그림 */}
          <img src={c.image} alt="네이버 보안 확인 그림" style={{ maxWidth: big ? '100%' : 360, width: '100%', borderRadius: 6, display: 'block' }} />
        </button>
      ) : null}
      {c.type !== 'approve' ? (
        <div className={n ? 'tb-mka-row' : 'row'} style={n ? undefined : { gap: 6 }}>
          <input
            className={input}
            autoFocus
            value={v}
            inputMode={c.type === 'code' ? 'numeric' : 'text'}
            autoComplete={c.type === 'code' ? 'one-time-code' : 'off'}
            placeholder={c.type === 'code' ? '인증번호' : '그림을 보고 답'}
            aria-label="보안 확인 답"
            onChange={(e) => setV(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void send()}
            style={n ? undefined : { flex: 1 }}
          />
          <button type="button" className={btn} disabled={!v.trim() || busy} onClick={() => void send()}>
            {busy ? '보내는 중' : '맥미니에 넣기'}
          </button>
        </div>
      ) : null}
      <div className={cap}>
        {c.type === 'approve'
          ? `계정 주인 휴대폰의 네이버 앱(또는 문자)에서 승인하면 맥미니가 알아서 이어 가요 · 남은 시간 ${left}`
          : `맥미니가 답을 넣고 다시 로그인해요. 틀리면 새 문제가 여기 떠요(3번까지) · 남은 시간 ${left}`}
      </div>
    </div>
  );
}
