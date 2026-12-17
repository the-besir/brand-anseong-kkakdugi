'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from '@the-besir/ui';
import {
  cancelHear,
  currentEngine,
  fixRules,
  hasBrowserStt,
  hearOnce,
  logVoice,
  flushVoice,
} from '@/components/wake';
import { cer, deviceTag, sameSay } from '@/lib/voice-metrics';
import { stripWake, voiceFix, wakeMatch } from '@/lib/wake-rules';

/** 기본 시험 문장: 호출 4번 + 실제로 많이 시킬 말 16개 (매장 이름 · 숫자 · 품목 · 날짜가 고르게) */
const DEFAULT_LINES = [
  '깍두기야',
  '오늘 브리핑 해줘',
  '어제 매출 얼마야',
  '오창점 10월 매출 작년이랑 비교해줘',
  '본점에 쭈꾸미 5통 발주해줘',
  '깍두기야',
  '이번 달 로열티 얼마야',
  '어제 리뷰 몇 개 달렸어',
  '오늘 발주 안 한 매장 어디야',
  '청주지웰시티점 매출 왜 떨어졌어',
  '깍두기야',
  '동탄점 이번 주 매출 알려줘',
  '진사리점 어제 점심 매출 얼마야',
  '구리갈매점 최근 리뷰 보여줘',
  '내일 오후 3시에 박달점 방문 일정 잡아줘',
  '깍두기야',
  '경기광주점 지난달이랑 비교해줘',
  '요즘 프랜차이즈 뉴스 있어',
  '매출 떨어진 매장 알려줘',
  '다음 주 화요일 일정 알려줘',
];
const LINES_KEY = 'kk.voiceTestLines';
const isWakeLine = (s: string) => /^\s*깍두기야?[\s.!?~]*$/.test(s);

type Res = {
  i: number;
  expected: string;
  raw: string;
  fixed: string;
  ok: boolean;
  cer: number;
  cerFixed: number;
  ms: number | null;
  wake: boolean;
};

const pct = (a: number, b: number) =>
  b ? `${Math.round((a / b) * 1000) / 10}%` : '-';
const cerTxt = (v: number | null | undefined) =>
  v == null ? '-' : `${Math.round(v * 1000) / 10}%`;
const avg = (a: number[]) =>
  a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;

function score(
  i: number,
  expected: string,
  raw: string,
  ms: number | null,
): Res {
  const wake = isWakeLine(expected);
  if (wake) {
    const ok = !!wakeMatch(raw);
    return {
      i,
      expected,
      raw,
      fixed: raw,
      ok,
      cer: cer(expected, raw),
      cerFixed: cer(expected, raw),
      ms,
      wake,
    };
  }
  const r = stripWake(raw);
  const fixed = voiceFix(r, fixRules());
  return {
    i,
    expected,
    raw: r,
    fixed,
    ok: sameSay(expected, fixed),
    cer: cer(expected, r),
    cerFixed: cer(expected, fixed),
    ms,
    wake,
  };
}

export function summarize(R: Res[]) {
  const C = R.filter((x) => !x.wake),
    W = R.filter((x) => x.wake);
  return {
    n: C.length,
    ok: C.filter((x) => x.ok).length,
    cer: avg(C.map((x) => x.cer)),
    cerFixed: avg(C.map((x) => x.cerFixed)),
    wakeN: W.length,
    wakeOk: W.filter((x) => x.ok).length,
    ms: avg(R.flatMap((x) => (x.ms == null ? [] : [x.ms]))),
  };
}

function csv(rows: (string | number | boolean | null)[][]) {
  return (
    '﻿' +
    rows
      .map((r) =>
        r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','),
      )
      .join('\n')
  );
}
export function download(name: string, text: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([text], { type: 'text/csv;charset=utf-8' }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * 인식률 시험: 화면에 뜬 문장을 차례로 읽으면 받아 적은 말을 정답과 비교해 채점한다.
 * 결과는 서버 기록(kind test)에도 남아 '시험 기록'에서 기기 · 장소 · 방식별로 비교할 수 있다.
 */
export function VoiceTest({ onSaved }: { onSaved?: () => void }) {
  const [lines, setLines] = useState(DEFAULT_LINES.join('\n'));
  const [place, setPlace] = useState('');
  const [force, setForce] = useState<'auto' | 'stt'>('auto');
  const [run, setRun] = useState<{
    id: string;
    engine: 'sr' | 'stt';
    device: string;
    place: string;
  } | null>(null);
  const [idx, setIdx] = useState(-1);
  const [phase, setPhase] = useState<'' | 'listen' | 'hear' | 'score'>('');
  const [partial, setPartial] = useState('');
  const [res, setRes] = useState<Res[]>([]);
  const stop = useRef(false);
  const skip = useRef(false);
  const [canSr, setCanSr] = useState(false);

  useEffect(() => {
    setCanSr(hasBrowserStt());
    try {
      const l = localStorage.getItem(LINES_KEY);
      if (l) setLines(l);
    } catch {}
  }, []);

  const L = lines
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  const running = !!run && idx >= 0;

  /** 한 문장 듣고 채점 · 기록. 건너뛰면 null */
  async function one(
    i: number,
    r: NonNullable<typeof run>,
  ): Promise<Res | null> {
    setIdx(i);
    setPartial('');
    setPhase('listen');
    skip.current = false;
    const h = await hearOnce({
      force: force === 'stt' ? 'stt' : undefined,
      onSpeech: () => setPhase('hear'),
      onPartial: setPartial,
    });
    if (stop.current || skip.current) return null;
    const x = score(i, L[i], h.raw, h.ms);
    setPhase('score');
    logVoice({
      kind: 'test',
      engine: r.engine,
      raw: x.raw,
      fixed: x.fixed,
      expected: x.expected,
      ok: x.ok,
      cer: x.cer,
      cerFixed: x.cerFixed,
      ms: x.ms ?? undefined,
      runId: r.id,
      place: r.place || undefined,
    });
    return x;
  }

  async function start() {
    if (!L.length) return toast('시험할 문장을 한 줄에 하나씩 적어 주세요');
    try {
      localStorage.setItem(LINES_KEY, lines);
    } catch {}
    const r = {
      id: crypto.randomUUID(),
      engine: force === 'stt' ? ('stt' as const) : currentEngine(),
      device: deviceTag(),
      place: place.trim(),
    };
    setRun(r);
    setRes([]);
    stop.current = false;
    for (let i = 0; i < L.length; i++) {
      const x = await one(i, r);
      if (stop.current) break;
      if (x) setRes((p) => [...p, x]);
      await new Promise((ok) => setTimeout(ok, 700));
    }
    setIdx(-1);
    setPhase('');
    flushVoice();
    onSaved?.();
    if (!stop.current)
      toast('시험을 마쳤어요. 결과가 서버 시험 기록에도 남았어요', 3000);
  }

  async function redo(k: number) {
    if (!run || running) return;
    const old = res[k];
    setRun(run);
    const x = await one(old.i, run);
    setIdx(-1);
    setPhase('');
    if (x) setRes((p) => p.map((y, j) => (j === k ? x : y)));
    flushVoice();
    onSaved?.();
  }

  const S = summarize(res);
  const exportCsv = () =>
    download(
      `인식률시험_${run?.device ?? ''}_${new Date().toISOString().slice(0, 10)}.csv`,
      csv([
        [
          '번호',
          '문장',
          '들은 말',
          '고친 말',
          '정답',
          '글자 오류율(원문)',
          '글자 오류율(보정)',
          '받아쓰기 ms',
          '방식',
          '기기',
          '장소',
        ],
        ...res.map((x) => [
          x.i + 1,
          x.expected,
          x.raw,
          x.fixed,
          x.ok ? 'O' : 'X',
          cerTxt(x.cer),
          cerTxt(x.cerFixed),
          x.ms == null ? '' : Math.round(x.ms),
          run?.engine ?? '',
          run?.device ?? '',
          run?.place ?? '',
        ]),
      ]),
    );

  return (
    <div className="card" style={{ marginTop: 6 }}>
      <h3>
        인식률 시험{' '}
        <span className="xs mut" style={{ fontWeight: 500 }}>
          화면에 뜬 문장을 차례로 읽으면 자동으로 채점해요
        </span>
      </h3>
      {!running ? (
        <>
          <div
            className="row"
            style={{ flexWrap: 'wrap', gap: 10, marginTop: 6 }}
          >
            <label className="sm grow">
              장소 · 상황 메모{' '}
              <input
                value={place}
                onChange={(e) => setPlace(e.target.value)}
                placeholder="예: 사무실 조용함 / 본점 저녁 영업 중"
                maxLength={80}
              />
            </label>
            <label className="sm">
              받아쓰기{' '}
              <select
                style={{ width: 'auto' }}
                value={force}
                onChange={(e) => setForce(e.target.value as 'auto' | 'stt')}
              >
                <option value="auto">
                  {canSr
                    ? '이 기기 기본 (브라우저)'
                    : '이 기기 기본 (서버 Gemini)'}
                </option>
                {canSr && (
                  <option value="stt">서버 Gemini 로 고정 (비교용)</option>
                )}
              </select>
            </label>
            <button className="btn pri" onClick={() => void start()}>
              🎙 시험 시작 ({L.length}문장)
            </button>
          </div>
          <details style={{ marginTop: 8 }}>
            <summary className="sm">
              시험 문장 고치기 ({L.length}줄 · “깍두기야”만 있는 줄은 호출 시험)
            </summary>
            <textarea
              value={lines}
              onChange={(e) => setLines(e.target.value)}
              rows={10}
              style={{ width: '100%', marginTop: 6 }}
            />
            <button
              className="btn sm ghost"
              onClick={() => setLines(DEFAULT_LINES.join('\n'))}
            >
              기본 문장으로
            </button>
          </details>
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: '14px 0' }}>
          <div className="xs mut">
            {idx + 1} / {L.length} ·{' '}
            {phase === 'listen'
              ? '읽어 주세요'
              : phase === 'hear'
                ? '듣는 중…'
                : '채점 중'}
          </div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 800,
              margin: '10px 0',
              wordBreak: 'keep-all',
            }}
          >
            {L[idx]}
          </div>
          <div className="sm mut" style={{ minHeight: 20 }}>
            {partial ? `“${partial}”` : ''}
          </div>
          <div
            className="row"
            style={{ justifyContent: 'center', gap: 6, marginTop: 10 }}
          >
            <button
              className="btn sm"
              onClick={() => {
                skip.current = true;
                cancelHear();
              }}
            >
              건너뛰기
            </button>
            <button
              className="btn sm ghost"
              onClick={() => {
                stop.current = true;
                cancelHear();
              }}
            >
              멈추기
            </button>
          </div>
        </div>
      )}

      {res.length > 0 && (
        <>
          <div
            className="row"
            style={{ flexWrap: 'wrap', gap: 16, margin: '12px 0 8px' }}
          >
            <div>
              <div className="xs mut">명령 정답률 (보정 뒤)</div>
              <b style={{ fontSize: 20 }}>{pct(S.ok, S.n)}</b>{' '}
              <span className="xs mut">
                {S.ok}/{S.n}
              </span>
            </div>
            <div>
              <div className="xs mut">글자 오류율 원문 → 보정</div>
              <b style={{ fontSize: 20 }}>
                {cerTxt(S.cer)} → {cerTxt(S.cerFixed)}
              </b>
            </div>
            <div>
              <div className="xs mut">호출 성공</div>
              <b style={{ fontSize: 20 }}>{pct(S.wakeOk, S.wakeN)}</b>{' '}
              <span className="xs mut">
                {S.wakeOk}/{S.wakeN}
              </span>
            </div>
            <div>
              <div className="xs mut">받아쓰기 시간</div>
              <b style={{ fontSize: 20 }}>
                {S.ms == null ? '-' : `${(S.ms / 1000).toFixed(1)}초`}
              </b>
            </div>
            <span className="grow" />
            <div className="xs mut" style={{ alignSelf: 'flex-end' }}>
              {run?.engine === 'sr' ? '브라우저 받아쓰기' : '서버 Gemini'} ·{' '}
              {run?.device}
              {run?.place ? ` · ${run.place}` : ''}
            </div>
            <button
              className="btn sm"
              style={{ alignSelf: 'flex-end' }}
              onClick={exportCsv}
            >
              엑셀(CSV) 받기
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>문장</th>
                  <th>들은 말</th>
                  <th>고친 말</th>
                  <th>정답</th>
                  <th>오류율</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {res.map((x, k) => (
                  <tr key={k}>
                    <td className="xs">{x.i + 1}</td>
                    <td className="sm">{x.expected}</td>
                    <td className="sm">
                      {x.raw || <span className="mut">(못 들음)</span>}
                    </td>
                    <td className={`sm ${x.fixed !== x.raw ? 'grn' : ''}`}>
                      {x.wake ? '' : x.fixed}
                    </td>
                    <td className={x.ok ? 'grn' : 'red'}>{x.ok ? 'O' : 'X'}</td>
                    <td className="xs">
                      {x.wake ? '' : `${cerTxt(x.cer)} → ${cerTxt(x.cerFixed)}`}
                    </td>
                    <td>
                      <button
                        className="btn sm ghost"
                        disabled={running}
                        onClick={() => void redo(k)}
                      >
                        다시
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="note" style={{ marginTop: 8 }}>
            정답은 띄어쓰기 · 문장부호를 빼고 보정 사전을 거친 말이 문장과
            똑같을 때만이에요. 글자 오류율은 고쳐야 할 글자 수 ÷ 문장 글자
            수(낮을수록 좋음). “다시”로 다시 읽으면 서버에는 두 번 다 남아요.
          </div>
        </>
      )}
    </div>
  );
}
