'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { VoiceLogRow, VoiceSummary } from '@the-besir/shared';
import { Icon, Sk, SkWrap, TbSelect, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import {
  cancelHear,
  currentEngine,
  delVoiceLog,
  fixRules,
  flushVoice,
  hasBrowserStt,
  hearOnce,
  logFix,
  logVoice,
  setFixRules,
  useWake,
  voiceLog,
} from '@/components/wake';
import { deviceTag } from '@/lib/voice-metrics';
import { playChime, playShort, setTts, speakText, ttsBright, ttsRate, ttsVoice, useVoice, VOICES, type SoundReport } from '../../_dash/voice';
import { VoiceAppCard } from '../voice-app';
import { VoiceEnroll } from '../voice-enroll';
import { cerTxt, csv, download, isWakeLine, LINES_KEY, pct, score, summarize, type Res } from '../voice-test';
import './me-n.css';

/* =====================================================================
 * 내 설정 › 음성 설정 2차 (skin n). 기능 · 저장 위치는 옛 화면(voice-tab · voice-test · voice-stats)과 같다.
 *  - 맨 위: 음성 인식이 얼마나 잘 되는지 (시험 정답률 큰 숫자 + 기기별 실제 사용)
 *  - 읽어주는 목소리 · 보정 사전 · 최근 인식 기록 · 인식률 시험 · 시험 기록
 * ===================================================================== */

const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
const dt = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });
const eng = (e: string) => (e === 'sr' ? '브라우저' : '서버 Gemini');
const rate = (a: number, b: number) => (b ? a / b : 0);
const pctN = (v: number) => `${Math.round(v * 1000) / 10}%`;
const sec = (ms: number | null) => (ms == null ? '—' : `${(ms / 1000).toFixed(1)}초`);
const KIND: Record<string, string> = {
  wake: '호출어로 부름',
  tap: '버튼으로 부름',
  cmd: '명령',
  dictate: '입력창 받아쓰기',
  empty: '못 들음',
  close: '잘못 불렀어 · 닫아',
  again: '다시 말해 줘',
  fix: '사람이 고침',
  test: '인식률 시험',
};
/** 기본 시험 문장: 호출 4번 + 실제로 많이 시킬 말 16개 (데모 매장 이름 · 숫자 · 품목 · 날짜가 고르게) */
const DEMO_LINES = [
  '깍두기야',
  '오늘 브리핑 해줘',
  '어제 매출 얼마야',
  '동탄호수점 지난달 매출 작년이랑 비교해줘',
  '안성본점에 쭈꾸미 5통 발주해줘',
  '깍두기야',
  '이번 달 로열티 얼마야',
  '어제 리뷰 몇 개 달렸어',
  '오늘 발주 안 한 매장 어디야',
  '대전둔산점 매출 왜 떨어졌어',
  '깍두기야',
  '평택고덕점 이번 주 매출 알려줘',
  '공도점 어제 점심 매출 얼마야',
  '수원인계점 최근 리뷰 보여줘',
  '내일 오후 3시에 판교역점 방문 일정 잡아줘',
  '깍두기야',
  '천안불당점 지난달이랑 비교해줘',
  '요즘 프랜차이즈 뉴스 있어',
  '매출 떨어진 매장 알려줘',
  '다음 주 화요일 일정 알려줘',
];
/** 이 비율을 넘으면 주의 색 */
const WARN = 0.1;

/* ---------- 맨 위: 인식 상태 ---------- */
function VoiceHero({ S, days }: { S: VoiceSummary | null; days: number }) {
  if (!S)
    return (
      <SkWrap label="음성 기록을 불러오는 중">
        <div className="tb-panel tb-ai-sk2">
          <div>
            <Sk w={140} h={14} />
            <Sk w={160} h={48} />
            <Sk w="80%" h={12} />
          </div>
          <div className="tb-ai-sk2-l">
            <Sk h={12} />
            <Sk h={12} />
            <Sk h={12} />
            <Sk h={12} />
          </div>
        </div>
      </SkWrap>
    );
  const T = S.tests;
  const n = T.reduce((a, t) => a + t.n, 0);
  const ok = T.reduce((a, t) => a + t.ok, 0);
  // 호출 시험이 없는 묶음은 빼고, 맞힌 수가 문장 수를 넘지 않게
  const wN = T.reduce((a, t) => a + t.wakeN, 0);
  const wOk = T.reduce((a, t) => a + Math.min(t.wakeOk, t.wakeN), 0);
  const avg = (xs: (number | null)[]) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const c0 = avg(T.map((t) => t.cer));
  const c1 = avg(T.map((t) => t.cerFixed));
  const ms = avg(T.map((t) => t.ms));
  const U = [...S.use].sort((a, b) => b.cmd + b.dictate - (a.cmd + a.dictate));
  const cell = (a: number, b: number, sub: string) => {
    const r = rate(a, b);
    return (
      <span className={`r ${b && r >= WARN ? 'is-warn' : ''}`}>
        <b>{b ? pctN(r) : '—'}</b>
        <small>{sub}</small>
      </span>
    );
  };
  return (
    <section className="tb-panel tb-hero tb-ai-vh">
      <div className="tb-hero-k">
        <p className="tb-hero-l">명령 정답률 · 최근 {days}일 시험</p>
        <p className="tb-hero-v">
          {n ? Math.round(rate(ok, n) * 1000) / 10 : '—'}
          {n ? <span className="tb-u">%</span> : null}
        </p>
        <p className="tb-hero-d">{T.length ? `시험 ${T.length}번 · ${n}문장 중 ${ok}문장 맞힘 (보정 사전을 거친 뒤)` : '아직 시험 기록이 없어요. 아래 인식률 시험을 해 보세요'}</p>
        <dl className="tb-kv">
          <div>
            <dt>글자 오류율</dt>
            <dd>
              <span>원문 {cerTxt(c0)} →</span>
              보정 {cerTxt(c1)}
            </dd>
          </div>
          <div>
            <dt>호출 성공</dt>
            <dd>
              <span>
                {wOk}/{wN}
              </span>
              {pct(wOk, wN)}
            </dd>
          </div>
          <div>
            <dt>받아쓰기 시간</dt>
            <dd>평균 {sec(ms)}</dd>
          </div>
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>기기별 실제 사용</h2>
          <p>{S.scope === 'all' ? '모든 계정' : '내 기록'} · 10% 넘으면 주황</p>
        </header>
        {U.length ? (
          <div className="tb-ai-dev" role="table" aria-label="기기별 실제 사용">
            <div className="tb-ai-dev-h" role="row">
              <span role="columnheader">기기 · 받아쓰기</span>
              <span role="columnheader" className="r">
                받아 적음
              </span>
              <span role="columnheader" className="r">
                못 들음
              </span>
              <span role="columnheader" className="r">
                다시 말해 줘
              </span>
              <span role="columnheader" className="r">
                사람이 고침
              </span>
              <span role="columnheader" className="r">
                잘못 켜짐
              </span>
            </div>
            {U.map((u) => {
              const said = u.cmd + u.dictate;
              return (
                <div key={u.engine + u.device} className="tb-ai-dev-r" role="row">
                  <span role="cell" className="l">
                    <b>{u.device}</b>
                    <small>
                      {eng(u.engine)} · 부름 {u.wake + u.tap}
                    </small>
                  </span>
                  <span role="cell" className="r">
                    <b>{said}건</b>
                  </span>
                  {cell(u.empty, said + u.empty, `${u.empty}건`)}
                  {cell(u.again, said, `${u.again}건`)}
                  {cell(u.fix, said, u.fixCer != null ? `오류율 ${cerTxt(u.fixCer)}` : `${u.fix}건`)}
                  {cell(u.close, u.wake, `${u.close}건`)}
                </div>
              );
            })}
          </div>
        ) : (
          <p className="tb-ai-none">아직 음성으로 쓴 기록이 없어요.</p>
        )}
      </div>
    </section>
  );
}

/* ---------- 읽어주는 목소리 ---------- */
type Snd = { step: string; c?: SoundReport; g?: SoundReport } | null;
const HOW = { ai: 'AI 목소리', device: '기기 목소리', chime: '효과음', none: '' };
function TtsSet() {
  const [snd, setSnd] = useState<Snd>(null);
  const soundTest = async () => {
    setSnd({ step: '효과음 재생 중…' });
    const c = await playChime();
    setSnd({ step: '“네, 말씀하세요” 재생 중…', c });
    const g = await playShort('네, 말씀하세요');
    setSnd({ step: '', c, g });
  };
  const rt = ttsRate();
  const bright = ttsBright();
  return (
    <section className="tb-panel tb-ai-tset">
      <header className="tb-sec-h">
        <h2>읽어주는 목소리</h2>
        <p>브리핑 · 대답을 읽어 줄 때 쓰는 AI 여성 목소리예요. 이 기기에만 저장돼요.</p>
      </header>
      <div className="tb-ai-row">
        <div className="tb-ai-row-l">
          <b>목소리</b>
          <small>바꾸면 바로 들려 드려요</small>
        </div>
        <TbSelect
          label="목소리"
          value={ttsVoice()}
          options={Object.entries(VOICES).map(([v, l]) => ({ value: v, label: l }))}
          onChange={(v) => {
            setTts('ttsVoice', v);
            void speakText('안녕하세요 대표님! 이 목소리로 읽어 드릴게요. 오늘도 힘내세요!', '목소리 들어보기');
          }}
        />
      </div>
      <div className="tb-ai-row">
        <div className="tb-ai-row-l">
          <b>속도</b>
          <small>빠를수록 짧게 끝나요</small>
        </div>
        <div className="tb-seg" role="group" aria-label="읽는 속도">
          {[1, 1.1, 1.2, 1.3, 1.4, 1.5].map((x) => (
            <button key={x} type="button" aria-pressed={rt === x} onClick={() => setTts('ttsRate', x)}>
              {x === 1 ? '보통' : `${x}배`}
            </button>
          ))}
        </div>
      </div>
      <div className="tb-ai-row">
        <div className="tb-ai-row-l">
          <b id="tb-ai-bright">밝은 톤</b>
          <small>조금 더 높고 밝게 읽어요</small>
        </div>
        <button type="button" role="switch" aria-checked={bright} aria-labelledby="tb-ai-bright" className="tb-ai-sw" onClick={() => setTts('ttsBright', !bright)}>
          <i />
        </button>
      </div>
      <div className="tb-ai-acts">
        <button
          type="button"
          className="tb-btn"
          onClick={() =>
            void speakText('네, 대표님! 동탄호수점 지난달 매출은 1억 2,690만 원이에요. 작년 같은 달보다 6.5퍼센트 늘었어요.', '목소리 들어보기')
          }
        >
          <Icon name="spk" size={16} />
          들어보기
        </button>
        <button type="button" className="tb-btn" onClick={() => void soundTest()}>
          <Icon name="bell" size={16} />
          부를 때 소리 시험
        </button>
      </div>
      {snd ? (
        <div className="tb-ai-snd" role="status">
          {snd.step ? <p>{snd.step}</p> : null}
          {snd.c ? (
            <p>
              <span>효과음</span>
              {snd.c.ok ? <b className="tb-lv is-ok">남</b> : <b className="tb-lv is-risk">안 남</b>}
              {snd.c.ok ? null : <small>{snd.c.err}</small>}
            </p>
          ) : null}
          {snd.g ? (
            <p>
              <span>첫 대답</span>
              {snd.g.ok ? <b className="tb-lv is-ok">{HOW[snd.g.how] || '남'}</b> : <b className="tb-lv is-risk">안 남</b>}
              <small>
                {[!snd.g.ok ? snd.g.err : '', snd.g.fetchMs != null ? `목소리 준비 ${snd.g.fetchMs}ms` : '', snd.g.ok && snd.g.err ? `참고: ${snd.g.err}` : '']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </p>
          ) : null}
          <p className="tb-ai-snd-n">아이폰은 무음 스위치 · 볼륨도 확인해 주세요</p>
        </div>
      ) : null}
    </section>
  );
}

/* ---------- 음성 보정 사전 ---------- */
function FixDict() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const R = fixRules();
  const add = () => {
    const f = from.trim(),
      t = to.trim();
    if (!f || !t) return toast('두 칸을 모두 넣어 주세요');
    setFixRules([...R, { from: f, to: t, at: kstToday() }]);
    setFrom('');
    setTo('');
  };
  return (
    <section className="tb-panel tb-ai-fix">
      <header className="tb-sec-h">
        <h2>음성 보정 사전</h2>
        <p>{R.length}개 · 이렇게 들리면 → 이렇게 고쳐서 알아들어요</p>
      </header>
      <div className="tb-ai-fix-add">
        <input className="tb-in" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="들린 말 (예: 주구미)" aria-label="들린 말" />
        <span aria-hidden="true">→</span>
        <input
          className="tb-in"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="고칠 말 (예: 쭈꾸미)"
          aria-label="고칠 말"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) add();
          }}
        />
        <button type="button" className="tb-btn tb-btn-pri" onClick={add}>
          추가
        </button>
      </div>
      {R.length ? (
        <ul className="tb-ai-rules">
          {R.map((r, i) => (
            <li key={i}>
              <span className="f">{r.from}</span>
              <span className="a" aria-hidden="true">
                →
              </span>
              <b>{r.to}</b>
              <time>{r.at ?? ''}</time>
              <button type="button" className="tb-btn tb-btn-text" onClick={() => setFixRules(R.filter((_, k) => k !== i))}>
                삭제
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-ai-none tb-ai-gap">아직 직접 추가한 규칙이 없어요. 최근 음성 인식 기록의 &apos;고치기&apos;로도 추가돼요.</p>
      )}
      <p className="tb-ai-foot-n">
        기본으로 고치는 것: 주꾸미/쭈구미→쭈꾸미, 발추→발주, 배출→매출, 로얄티→로열티, 부리핑→브리핑, 감행계약서→가맹계약서, 다섯 통→5통, 열 개→10개, 5동→5통, 잘못 들린 매장 이름 · 띄어 쓴 매장 이름 붙이기
      </p>
    </section>
  );
}

/* ---------- 최근 음성 인식 기록 (이 기기) ---------- */
function RecentLog() {
  const [more, setMore] = useState(false);
  const [ed, setEd] = useState<{ at: string; v: string } | null>(null);
  const all = voiceLog().slice().reverse().slice(0, 40);
  const L = more ? all : all.slice(0, 8);
  const save = () => {
    if (!ed) return;
    const l = voiceLog().find((x) => x.at === ed.at);
    const right = ed.v.trim();
    setEd(null);
    if (!l || !right || right === l.fixed) return;
    logFix(l.fixed, right);
    const R = fixRules();
    if (R.some((r) => r.from === l.fixed && r.to === right)) return toast('이미 있는 규칙이에요');
    setFixRules([...R, { from: l.fixed, to: right, at: kstToday() }]);
    toast('보정 규칙을 배웠어요');
  };
  return (
    <section className="tb-panel tb-ai-rlog">
      <header className="tb-sec-h">
        <h2>최근 음성 인식 기록</h2>
        <p>이 기기에서 들은 말 {all.length}개 · 잘못 알아들었으면 고치기</p>
      </header>
      {all.length ? (
        <>
          <ul className="tb-ai-rl">
            {L.map((l) => (
              <li key={l.at}>
                <time>{dt(l.at)}</time>
                {ed?.at === l.at ? (
                  <div className="tb-ai-rl-ed">
                    <span className="h">들은 말 “{l.raw}”</span>
                    <input
                      className="tb-in"
                      value={ed.v}
                      autoFocus
                      aria-label="원래 하신 말"
                      onChange={(e) => setEd({ at: l.at, v: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) save();
                        if (e.key === 'Escape') setEd(null);
                      }}
                    />
                    <button type="button" className="tb-btn tb-btn-pri tb-ai-sm" onClick={save}>
                      저장
                    </button>
                    <button type="button" className="tb-btn tb-btn-text" onClick={() => setEd(null)}>
                      그만
                    </button>
                  </div>
                ) : (
                  <>
                    <span className="s">
                      {l.raw}
                      {l.raw !== l.fixed ? (
                        <>
                          <span className="a" aria-hidden="true">
                            →
                          </span>
                          <b>{l.fixed}</b>
                        </>
                      ) : null}
                    </span>
                    <span className="act">
                      <button type="button" className="tb-btn tb-btn-text" onClick={() => setEd({ at: l.at, v: l.fixed })}>
                        고치기
                      </button>
                      <button type="button" className="tb-btn tb-btn-text" aria-label="기록 지우기" onClick={() => delVoiceLog(l.at)}>
                        지우기
                      </button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
          {all.length > 8 ? (
            <button type="button" className={`tb-more ${more ? 'is-open' : ''}`} aria-expanded={more} onClick={() => setMore((v) => !v)}>
              {more ? '접기' : `${all.length - 8}개 더 보기`}
              <Icon name="chevD" size={16} />
            </button>
          ) : null}
        </>
      ) : (
        <p className="tb-ai-none">아직 음성으로 시킨 기록이 없어요. 깍두기를 부르거나 입력창 마이크로 말하면 여기에 쌓여요.</p>
      )}
    </section>
  );
}

/* ---------- 인식률 시험 ---------- */
function VoiceTestN({ onSaved }: { onSaved?: () => void }) {
  const [lines, setLines] = useState(DEMO_LINES.join('\n'));
  const [place, setPlace] = useState('');
  const [force, setForce] = useState<'auto' | 'stt'>('auto');
  const [run, setRun] = useState<{ id: string; engine: 'sr' | 'stt'; device: string; place: string } | null>(null);
  const [idx, setIdx] = useState(-1);
  const [phase, setPhase] = useState<'' | 'listen' | 'hear' | 'score'>('');
  const [partial, setPartial] = useState('');
  const [res, setRes] = useState<Res[]>([]);
  const stop = useRef(false);
  const skip = useRef(false);
  const [canSr, setCanSr] = useState(false);
  const [editL, setEditL] = useState(false);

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
  const nWake = L.filter(isWakeLine).length;
  const running = !!run && idx >= 0;

  async function one(i: number, r: NonNullable<typeof run>): Promise<Res | null> {
    setIdx(i);
    setPartial('');
    setPhase('listen');
    skip.current = false;
    const h = await hearOnce({ force: force === 'stt' ? 'stt' : undefined, onSpeech: () => setPhase('hear'), onPartial: setPartial });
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
    const r = { id: crypto.randomUUID(), engine: force === 'stt' ? ('stt' as const) : currentEngine(), device: deviceTag(), place: place.trim() };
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
    if (!stop.current) toast('시험을 마쳤어요. 결과가 서버 시험 기록에도 남았어요', 3000);
  }
  async function redo(k: number) {
    if (!run || running) return;
    const old = res[k];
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
        ['번호', '문장', '들은 말', '고친 말', '정답', '글자 오류율(원문)', '글자 오류율(보정)', '받아쓰기 ms', '방식', '기기', '장소'],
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
    <section className="tb-panel tb-ai-vt">
      <header className="tb-sec-h">
        <h2>인식률 시험</h2>
        <p>화면에 뜬 문장을 차례로 읽으면 자동으로 채점해요</p>
      </header>
      {!running ? (
        <>
          <div className="tb-ai-vt-f">
            <label>
              <span>장소 · 상황 메모</span>
              <input className="tb-in" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="예: 사무실 조용함 / 본점 저녁 영업 중" maxLength={80} />
            </label>
            <div className="tb-ai-vt-e">
              <span>받아쓰기</span>
              {canSr ? (
                <div className="tb-seg" role="group" aria-label="받아쓰기 방식">
                  <button type="button" aria-pressed={force === 'auto'} onClick={() => setForce('auto')}>
                    이 기기 기본 (브라우저)
                  </button>
                  <button type="button" aria-pressed={force === 'stt'} onClick={() => setForce('stt')}>
                    서버 Gemini (비교용)
                  </button>
                </div>
              ) : (
                <b>이 기기 기본 (서버 Gemini)</b>
              )}
            </div>
            <button type="button" className="tb-btn tb-btn-pri" onClick={() => void start()}>
              <Icon name="mic" size={16} />
              시험 시작 · {L.length}문장
            </button>
          </div>
          <div className="tb-ai-vt-l">
            <button type="button" className="tb-btn tb-btn-text" aria-expanded={editL} onClick={() => setEditL((v) => !v)}>
              시험 문장 {L.length}줄 · 호출 시험 {nWake}줄 {editL ? '접기' : '고치기'}
              <Icon name="chevD" size={16} />
            </button>
            {editL ? (
              <>
                <textarea className="tb-in tb-ai-ta" value={lines} onChange={(e) => setLines(e.target.value)} rows={10} aria-label="시험 문장 (한 줄에 하나)" />
                <p className="tb-ai-foot-n">
                  한 줄에 한 문장. “깍두기야”만 있는 줄은 호출 시험이에요.{' '}
                  <button type="button" className="tb-link" onClick={() => setLines(DEMO_LINES.join('\n'))}>
                    기본 문장으로
                  </button>
                </p>
              </>
            ) : null}
          </div>
        </>
      ) : (
        <div className="tb-ai-vt-run" role="status">
          <p className="s">
            {idx + 1} / {L.length} · {phase === 'listen' ? '읽어 주세요' : phase === 'hear' ? '듣는 중…' : '채점 중'}
          </p>
          <p className="q">{L[idx]}</p>
          <p className="p">{partial ? `“${partial}”` : ''}</p>
          <div className="tb-ai-acts">
            <button
              type="button"
              className="tb-btn"
              onClick={() => {
                skip.current = true;
                cancelHear();
              }}
            >
              건너뛰기
            </button>
            <button
              type="button"
              className="tb-btn tb-btn-text"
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

      {res.length > 0 ? (
        <div className="tb-ai-vt-res">
          <dl className="tb-ai-vt-sum">
            <div>
              <dt>명령 정답률 (보정 뒤)</dt>
              <dd>
                {pct(S.ok, S.n)}
                <small>
                  {S.ok}/{S.n}
                </small>
              </dd>
            </div>
            <div>
              <dt>글자 오류율 원문 → 보정</dt>
              <dd>
                {cerTxt(S.cer)} → {cerTxt(S.cerFixed)}
              </dd>
            </div>
            <div>
              <dt>호출 성공</dt>
              <dd>
                {pct(S.wakeOk, S.wakeN)}
                <small>
                  {S.wakeOk}/{S.wakeN}
                </small>
              </dd>
            </div>
            <div>
              <dt>받아쓰기 시간</dt>
              <dd>{sec(S.ms)}</dd>
            </div>
          </dl>
          <p className="tb-ai-vt-meta">
            {run?.engine === 'sr' ? '브라우저 받아쓰기' : '서버 Gemini'} · {run?.device}
            {run?.place ? ` · ${run.place}` : ''}
            <span className="tb-grow" />
            <button type="button" className="tb-btn tb-ai-sm" onClick={exportCsv}>
              <Icon name="download" size={16} />
              엑셀(CSV) 받기
            </button>
          </p>
          <ol className="tb-ai-vt-rows">
            {res.map((x, k) => (
              <li key={k} className={x.ok ? '' : 'is-x'}>
                <span className="i">{x.i + 1}</span>
                <span className="e">
                  <b>{x.expected}</b>
                  <small>
                    들은 말 {x.raw || '(못 들음)'}
                    {!x.wake && x.fixed !== x.raw ? ` → 고친 말 ${x.fixed}` : ''}
                  </small>
                </span>
                <span className="o">{x.ok ? <b className="tb-lv is-ok">맞음</b> : <b className="tb-lv is-risk">틀림</b>}</span>
                <span className="c">{x.wake ? '' : `${cerTxt(x.cer)} → ${cerTxt(x.cerFixed)}`}</span>
                <button type="button" className="tb-btn tb-btn-text" disabled={running} onClick={() => void redo(k)}>
                  다시
                </button>
              </li>
            ))}
          </ol>
          <p className="tb-ai-foot-n">
            정답은 띄어쓰기 · 문장부호를 빼고 보정 사전을 거친 말이 문장과 똑같을 때만이에요. 글자 오류율은 고쳐야 할 글자 수 ÷ 문장 글자 수(낮을수록 좋음). “다시”로 다시 읽으면 서버에는 두 번 다 남아요.
          </p>
        </div>
      ) : null}
    </section>
  );
}

/* ---------- 서버에 쌓인 시험 기록 ---------- */
function TestLog({ S, days }: { S: VoiceSummary | null; days: number }) {
  const exportCsv = async () => {
    try {
      const R = await api<VoiceLogRow[]>(`ai/voice-log?days=${days}`);
      download(
        `음성기록_${days}일_${new Date().toISOString().slice(0, 10)}.csv`,
        csv([
          ['시각', '사람', '종류', '받아쓰기', '기기', '들은 말', '고친 말', '정답 문장', '정답', '오류율(원문)', '오류율(보정)', '받아쓰기 ms', '시험 묶음', '장소'],
          ...R.map((r) => [
            dt(r.at),
            r.userName,
            KIND[r.kind] ?? r.kind,
            eng(r.engine),
            r.device,
            r.raw,
            r.fixed,
            r.expected === 'dictate' ? '' : r.expected,
            r.ok == null ? '' : r.ok ? 'O' : 'X',
            cerTxt(r.cer),
            cerTxt(r.cerFixed),
            r.ms,
            r.runId,
            r.place,
          ]),
        ]),
      );
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const T = S?.tests ?? [];
  return (
    <section className="tb-panel tb-ai-tl">
      <header className="tb-sec-h">
        <h2>인식률 시험 기록</h2>
        <p>
          {S?.scope === 'all' ? '모든 계정' : '내 기록'} · 최근 {days}일 · 서버에 쌓인 기록
        </p>
        <div className="tb-sec-a">
          <button type="button" className="tb-btn tb-ai-sm" onClick={() => void exportCsv()}>
            <Icon name="download" size={16} />
            음성 기록 CSV 받기
          </button>
        </div>
      </header>
      {T.length ? (
        <div className="tb-ai-tlg" role="table" aria-label="인식률 시험 기록">
          <div className="tb-ai-tlg-h" role="row">
            <span role="columnheader">언제 · 누가</span>
            <span role="columnheader">기기 · 장소</span>
            <span role="columnheader">명령 정답률</span>
            <span role="columnheader" className="r">
              오류율 원문 → 보정
            </span>
            <span role="columnheader" className="r">
              호출 성공
            </span>
            <span role="columnheader" className="r">
              시간
            </span>
          </div>
          {T.map((t) => (
            <div key={t.runId} className="tb-ai-tlg-r" role="row">
              <span role="cell" className="l">
                <b>{dt(t.at)}</b>
                <small>{t.userName}</small>
              </span>
              <span role="cell" className="l">
                <b>{t.device}</b>
                <small>
                  {eng(t.engine)} · {t.place}
                </small>
              </span>
              <span role="cell" className="g">
                <span className="b" aria-hidden="true">
                  <i style={{ width: `${rate(t.ok, t.n) * 100}%` }} />
                </span>
                <b>{pct(t.ok, t.n)}</b>
              </span>
              <span role="cell" className="r">
                {cerTxt(t.cer)} → {cerTxt(t.cerFixed)}
              </span>
              <span role="cell" className="r">
                {t.wakeN ? pct(Math.min(t.wakeOk, t.wakeN), t.wakeN) : '—'}
              </span>
              <span role="cell" className="r">
                {sec(t.ms)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="tb-ai-none">아직 시험 기록이 없어요. 위 인식률 시험을 해 보세요.</p>
      )}
      <p className="tb-ai-foot-n">
        못 들음 = 부른 뒤 아무 말도 받아 적지 못함. 사람이 고침 = 최근 음성 인식 기록에서 ‘고치기’로 바로잡은 말. 잘못 켜짐 = 호출어로 켜진 뒤 “잘못 불렀어 · 닫아”로 닫은 비율(추정).
      </p>
    </section>
  );
}

export function VoiceN() {
  useVoice();
  useWake();
  const [days, setDays] = useState(30);
  const [S, setS] = useState<VoiceSummary | null>(null);
  const [saved, setSaved] = useState(0);
  const load = useCallback(() => api<VoiceSummary>(`ai/voice-log/summary?days=${days}`).then(setS), [days]);
  useEffect(() => {
    load().catch((e: Error) => toast(e.message));
  }, [load, saved]);
  return (
    <div className="tb-stack tb-ai-me">
      <VoiceAppCard />
      <VoiceEnroll />
      <div className="tb-ai-uhd">
        <p>목소리 · 보정 사전 · 최근 기록은 이 기기에 두고, 인식 기록은 서버에 쌓아 기기별로 비교해요.</p>
        <div className="tb-chips" role="group" aria-label="기간">
          {[7, 30, 90].map((k) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={days === k} onClick={() => setDays(k)}>
              {k}일
            </button>
          ))}
        </div>
      </div>
      <VoiceHero S={S} days={days} />
      <TtsSet />
      <FixDict />
      <RecentLog />
      <VoiceTestN onSaved={() => setTimeout(() => setSaved((n) => n + 1), 1500)} />
      <TestLog S={S} days={days} />
    </div>
  );
}
