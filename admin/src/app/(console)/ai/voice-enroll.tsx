'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { wakeOn, wakeStart, wakeStop } from '@/components/wake';
import {
  build,
  features,
  loadTpl,
  saveTpl,
  score,
  threshold,
  type Feat,
  type Sens,
  type WakeTpl,
} from '@/lib/kws';
import { canRecord, recordVoice, speechRec, wavB64 } from '@/lib/wake-audio';
import { wakeMatch } from '@/lib/wake-rules';

const N = 5;
const SENS: Record<Sens, string> = {
  loose: '잘 알아듣게 (가끔 잘못 켜짐)',
  normal: '보통',
  strict: '엄격하게 (잘못 켜짐 적게)',
};

/** 녹음 한 번 ("깍두기야" 한 마디) */
const recOnce = (onLevel: (v: number) => void) =>
  recordVoice({ end: 400, maxSpeech: 2500, waitStart: 8000, onLevel });

/**
 * 음성 설정 › 내 목소리 등록: "깍두기야"를 5번 녹음해 이 기기에 견본으로 둔다.
 * 그다음부터 깍두기 대기가 말소리를 서버로 보내기 전에 휴대폰 안에서 견본과 비교한다(lib/kws.ts).
 * 브라우저 받아쓰기로 듣는 곳(PC 크롬 · 안드로이드 크롬)은 필요 없어서 보이지 않는다.
 */
export function VoiceEnroll({ auto, onDone }: { auto?: boolean; onDone?: (t: WakeTpl) => void } = {}) {
  const [show, setShow] = useState(false);
  const [tpl, setTpl] = useState<WakeTpl | null>(null);
  const [step, setStep] = useState<'' | 'rec' | 'test'>('');
  const [i, setI] = useState(0);
  const [msg, setMsg] = useState('');
  const [lv, setLv] = useState(0);
  const [result, setResult] = useState('');
  const stop = useRef(false);

  useEffect(() => {
    setShow(canRecord() && !speechRec());
    setTpl(loadTpl());
  }, []);
  // 깍두기 화면의 '“깍두기야”로 부르기 설정'에서 열면 바로 녹음을 시작한다
  const started = useRef(false);
  useEffect(() => {
    if (!auto || !show || started.current) return;
    started.current = true;
    void enroll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, show]);
  if (!show) return null;

  // 녹음하는 동안 깍두기 대기를 잠깐 멈춘다
  const pause = () => {
    const was = wakeOn();
    if (was) wakeStop(true);
    return () => {
      if (was) setTimeout(() => void wakeStart(true), 300);
    };
  };

  const enroll = async () => {
    const resume = pause();
    stop.current = false;
    setStep('rec');
    setResult('');
    const got: Feat[] = [];
    try {
      for (let n = 0; got.length < N && n < N + 4 && !stop.current; n++) {
        setI(got.length + 1);
        setMsg('“깍두기야” 하고 평소처럼 불러 주세요');
        const pcm = await recOnce(setLv);
        setLv(0);
        if (stop.current) break;
        if (!pcm) {
          setMsg('소리가 안 들렸어요. 다시 한 번');
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        const f = features(pcm);
        if (!f || f.total < 0.35 || f.total > 1.8) {
          setMsg('“깍두기야” 한 마디만 말씀해 주세요');
          await new Promise((r) => setTimeout(r, 1200));
          continue;
        }
        // 정말 "깍두기야"였는지 서버 받아쓰기로 한 번 확인 (안 되면 그냥 받는다)
        const said = await api<{ text: string }>('ai/stt', {
          body: { audio: wavB64(pcm), mime: 'audio/wav', mode: 'wake' },
        })
          .then((r) => r.text.trim())
          .catch(() => null);
        if (said !== null && said && !wakeMatch(said)) {
          setMsg(`“${said}”로 들렸어요. 다시 한 번`);
          await new Promise((r) => setTimeout(r, 1400));
          continue;
        }
        got.push(f.f);
        setMsg('좋아요!');
        await new Promise((r) => setTimeout(r, 500));
      }
    } catch (e) {
      toast('마이크를 열지 못했어요: ' + (e as Error).message, 4000);
    }
    setStep('');
    setLv(0);
    resume();
    if (stop.current) return;
    const t = build(got, tpl?.sens ?? 'normal');
    if (!t)
      return toast(
        '녹음이 서로 너무 달라요. 조용한 곳에서 다시 해 주세요',
        4000,
      );
    saveTpl(t);
    setTpl(t);
    if (onDone) return onDone(t);
    toast(
      `등록했어요 (견본 ${t.tpls.length}개). ‘확인해 보기’로 시험해 보세요`,
      4000,
    );
  };

  const test = async () => {
    if (!tpl) return;
    const resume = pause();
    setStep('test');
    setResult('');
    setMsg('아무 말이나 하거나 “깍두기야” 하고 불러 보세요');
    try {
      const pcm = await recOnce(setLv);
      const k = pcm ? score(tpl, pcm) : null;
      if (!k) setResult('소리가 안 들렸어요');
      else {
        const thr = threshold(tpl);
        const verdict =
          k.s <= thr
            ? '✅ 바로 알아들어요'
            : k.s <= thr * 2.2
              ? '🟡 비슷해서 서버로 한 번 더 확인해요'
              : '❌ 부른 게 아니라고 봐요';
        setResult(
          `${verdict} (거리 ${k.s.toFixed(2)} · 기준 ${thr.toFixed(2)})`,
        );
      }
    } catch (e) {
      setResult('마이크를 열지 못했어요: ' + (e as Error).message);
    }
    setStep('');
    setLv(0);
    resume();
  };

  const setSens = (s: Sens) => {
    if (!tpl) return;
    const t = { ...tpl, sens: s };
    saveTpl(t);
    setTpl(t);
  };

  return (
    <div className="card" style={{ marginTop: 6 }}>
      <div className="row" style={{ gap: 10, flexWrap: 'wrap' }}>
        <b className="grow">
          내 목소리로 “깍두기야” 알아듣기{' '}
          <span className="xs mut" style={{ fontWeight: 500 }}>
            {tpl
              ? `등록됨 · 견본 ${tpl.tpls.length}개${tpl.learned.length ? ` + 배운 것 ${tpl.learned.length}개` : ''}`
              : '등록 안 됨'}
          </span>
        </b>
        {step ? (
          <button
            className="btn sm"
            onClick={() => {
              stop.current = true;
              setStep('');
            }}
          >
            그만
          </button>
        ) : (
          <>
            {tpl && (
              <button className="btn sm" onClick={() => void test()}>
                확인해 보기
              </button>
            )}
            <button
              className={'btn sm' + (tpl ? '' : ' pri')}
              onClick={() => void enroll()}
            >
              {tpl ? '다시 등록' : `목소리 등록 (${N}번)`}
            </button>
          </>
        )}
      </div>
      <div className="sm mut" style={{ marginTop: 6, lineHeight: 1.6 }}>
        “깍두기야”를 {N}번 녹음해 두면, 깍두기 대기 중에 들리는 말을 휴대폰
        안에서 바로 비교해 더 빨리 알아듣고 서버로 보내는 말도 줄어요. 녹음은 이
        기기에만 저장돼요. 실제로 쓰는 곳(매장 · 차 안)에서 등록하면 더 잘
        알아들어요.
      </div>
      {step && (
        <div
          className="row"
          style={{ gap: 10, marginTop: 10, alignItems: 'center' }}
        >
          {step === 'rec' && (
            <b style={{ minWidth: 44 }}>
              {i} / {N}
            </b>
          )}
          <span className="grow sm">{msg}</span>
          <span
            style={{
              width: 80,
              height: 6,
              borderRadius: 3,
              background: 'var(--line, #ddd)',
              overflow: 'hidden',
            }}
          >
            <span
              style={{
                display: 'block',
                height: '100%',
                width: `${Math.round(lv * 100)}%`,
                background: 'var(--pri, #2a7)',
              }}
            />
          </span>
        </div>
      )}
      {result && (
        <div className="sm" style={{ marginTop: 8 }}>
          {result}
        </div>
      )}
      {tpl && !step && (
        <div
          className="row"
          style={{ gap: 10, marginTop: 8, flexWrap: 'wrap' }}
        >
          <label className="sm">
            알아듣는 정도{' '}
            <select
              style={{ width: 'auto' }}
              value={tpl.sens}
              onChange={(e) => setSens(e.target.value as Sens)}
            >
              {Object.entries(SENS).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            className="btn sm"
            onClick={() => {
              if (!confirm('등록한 목소리를 지울까요?')) return;
              saveTpl(null);
              setTpl(null);
              setResult('');
            }}
          >
            지우기
          </button>
        </div>
      )}
    </div>
  );
}
