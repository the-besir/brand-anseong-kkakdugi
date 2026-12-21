'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChatAction, ChatItem } from '@the-besir/shared';
import { toast, SkChat } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { KCube } from '@/components/kcube';
import { dictate, useWake, wakeAvailable, wakeBarOn } from '@/components/wake';
import { PHASE2 } from '@/lib/phase';
import { useSkin } from '@/design/skin';
import { AiN } from './v2/ai-n';
import { Svg } from '../_dash/ui';
import { speechLines, stopSpeak, useVoice } from '../_dash/voice';

/** 기존 본사앱 AI 비서 화면(viewAI)의 예시 칩. 회계(미수금)는 2차라 켜져 있을 때만 */
const CHIPS = [
  '오늘 브리핑 해줘',
  '어제 리뷰 몇 개 달렸어?',
  '오늘 발주 안 한 매장 어디야?',
  PHASE2 ? '이번 달 미수금 얼마야?' : '이번 달 매출 어때?',
  '청주지웰시티점 매출 왜 떨어졌어?',
  '요즘 프랜차이즈 뉴스 있어?',
  '오늘 날씨 어때?',
];

/** 대답이 이보다 길면 앞 몇 줄만 보이고 나머지는 '자세히 보기'로 */
const SHOW_LINES = 6;

const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
function dayLabel(ymd: string) {
  if (ymd === kstDay(new Date().toISOString())) return '오늘';
  const d = new Date(`${ymd}T12:00:00+09:00`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DOW[d.getUTCDay()]})`;
}
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' });

/** 승인 대기 일을 사람이 읽는 몇 줄로 */
function actionLines(a: ChatAction): string[] {
  if (a.kind === 'order') return [`매장: ${a.storeName}`, ...a.items.map((i) => `- ${i.name} ${i.qty}`), ...(a.memo ? [`메모: ${a.memo}`] : [])];
  return [`제목: ${a.title}`, `시각: ${a.start.replace('T', ' ')}${a.end ? ` ~ ${a.end.replace('T', ' ')}` : ''}${a.allDay ? ' (종일)' : ''}`, ...(a.location ? [`장소: ${a.location}`] : [])];
}

export default function AiPage() {
  const skin = useSkin();
  // 시안은 브라우저에서 정해진다(서버는 늘 지금 화면). 정해지기 전에 옛 화면이 잠깐 돌며 ?q= 를 먼저 보내지 않게 한 박자 기다린다
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  if (!on) return null;
  return <Suspense fallback={null}>{skin === 'n' ? <AiN /> : <AiChat />}</Suspense>;
}

/** AI 비서: 늘 대화. 승인 대기는 머리 오른쪽 승인함(빨간 숫자), 음성 설정 · 사용량 · 호출 켜기는 설정(/me). 말로 하기 · 깍두기 호출은 components/wake.tsx */
function AiChat() {
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get('q');
  const focus = sp.get('focus');
  const [boxOpen, setBoxOpen] = useState(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById('top-acts')), []);
  // 휴대폰 키보드 높이: 입력창이 키보드 바로 위에 붙어 다니게 (아이폰은 키보드가 화면을 덮기만 해서 visualViewport 로 잰다)
  // 안드로이드 앱은 키보드만큼 화면이 줄어들어서, 입력창을 누른 채 화면이 줄었으면 키보드가 열린 것으로 본다
  const [kb, setKb] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    let base = window.innerHeight;
    const f = () => {
      base = Math.max(base, window.innerHeight);
      const typing = document.activeElement === inputRef.current;
      const cover = vv ? Math.round(window.innerHeight - vv.height - vv.offsetTop) : 0;
      if (cover > 80) setKb(cover);
      else if (typing && base - window.innerHeight > 150) setKb(0);
      else setKb(null);
    };
    vv?.addEventListener('resize', f);
    vv?.addEventListener('scroll', f);
    window.addEventListener('resize', f);
    document.addEventListener('focusin', f);
    document.addEventListener('focusout', f);
    f();
    return () => {
      vv?.removeEventListener('resize', f);
      vv?.removeEventListener('scroll', f);
      window.removeEventListener('resize', f);
      document.removeEventListener('focusin', f);
      document.removeEventListener('focusout', f);
    };
  }, []);
  // 키보드가 열려 있는 동안 아래 메뉴는 숨긴다 (입력창이 키보드에 바로 붙게)
  useEffect(() => {
    document.body.classList.toggle('kb-open', kb !== null);
    // 키보드가 열리면 마지막 말이 입력창 바로 위에 오게 다시 내린다 (여백이 줄어 자리가 바뀌므로)
    if (kb !== null) requestAnimationFrame(() => toEnd(false));
    return () => document.body.classList.remove('kb-open');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb !== null]);
  const endRef = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<ChatItem[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastLen = useRef(0);

  const load = useCallback(() => api<ChatItem[]>('ai/chat').then(setItems), []);
  useEffect(() => {
    load().catch((e: Error) => toast(e.message));
  }, [load]);
  // 깍두기 호출(음성)로 보낸 말 · 실행도 바로 보이게
  useEffect(() => {
    const f = () => void load().catch(() => {});
    window.addEventListener('kk-ai-chat', f);
    return () => window.removeEventListener('kk-ai-chat', f);
  }, [load]);
  useWake();
  // 깍두기 호출 → 대화로 넘어옴: 대화 탭으로, 맨 아래로 부드럽게, 읽는 중인 대답 말풍선 표시 (wake.tsx chatFocus)
  const [speakId, setSpeakId] = useState<string | null>(null);
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ id: string | null; speaking: boolean }>).detail;
      setSpeakId(d.speaking ? d.id : null);
      if (!d.id) return;
      setTimeout(() => toEnd(true), 80);
    };
    window.addEventListener('kk-ai-focus', f);
    return () => window.removeEventListener('kk-ai-focus', f);
  }, []);
  const [canVoice, setCanVoice] = useState(false);
  useEffect(() => setCanVoice(wakeAvailable()), []);
  // 입력창 🎙: 받아 적어 입력창에 넣고 바로 보낸다 (기존 voice('ai'))
  const [hearing, setHearing] = useState(false);
  const mic = async () => {
    if (hearing) return;
    setHearing(true);
    try {
      const t = await dictate((p) => setText(p));
      if (t) void send(t);
      else {
        setText('');
        toast('잘 못 들었어요. 다시 눌러 말씀해 주세요');
      }
    } finally {
      setHearing(false);
    }
  };

  // 답을 쓰는 중인 것이 있으면 1.5초마다 다시 읽는다
  const running = !!items?.some((t) => t.status === 'RUNNING');
  useEffect(() => {
    if (!running) return;
    const h = setInterval(() => load().catch(() => {}), 1500);
    return () => clearInterval(h);
  }, [running, load]);

  // 들어오면 늘 최신 대화(맨 아래)부터. 새 말이 생겨도 맨 아래로
  useEffect(() => {
    if (!items) return;
    if (items.length !== lastLen.current) {
      // 처음 열 때는 바로(페이지 이동 · 글자 · 칸이 늦게 자리 잡아도 몇 번 더 내린다), 그 뒤 새 말은 부드럽게
      const first = lastLen.current === 0;
      lastLen.current = items.length;
      if (!first) return void requestAnimationFrame(() => toEnd(true));
      const ts = [0, 60, 200, 450, 900].map((ms) => setTimeout(() => toEnd(false), ms));
      return () => ts.forEach(clearTimeout);
    }
  }, [items]);
  function toEnd(smooth: boolean) {
    endRef.current?.scrollIntoView({ block: 'end', behavior: smooth ? 'smooth' : 'auto' });
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  const send = useCallback(
    async (raw: string) => {
      const t = raw.trim();
      if (!t) return;
      setText('');
      try {
        const it = await api<ChatItem>('ai/chat', { body: { text: t } });
        setItems((prev) => [...(prev ?? []), it]);
      } catch (e) {
        toast((e as Error).message);
        setText(t);
      }
    },
    [],
  );

  // 사이드바 '깍두기 문의': 입력창에 바로 적게
  useEffect(() => {
    if (!focus) return;
    router.replace('/ai');
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [focus, router]);

  // 홈의 '깍두기에게 물어보세요'에서 넘어온 말(?q=)은 한 번만 보낸다
  const sentQ = useRef(false);
  useEffect(() => {
    if (!q || sentQ.current) return;
    sentQ.current = true;
    router.replace('/ai');
    void send(q);
  }, [q, router, send]);

  const run = async (id: string) => {
    setBusy(id);
    try {
      const it = await api<ChatItem>(`ai/chat/${id}/run`, { method: 'POST' });
      setItems((prev) => prev?.map((x) => (x.id === id ? it : x)) ?? null);
      toast('실행했어요');
    } catch (e) {
      toast((e as Error).message, 4000);
    } finally {
      setBusy(null);
    }
  };
  const del = async (id: string) => {
    try {
      await api(`ai/chat/${id}`, { method: 'DELETE' });
      setItems((prev) => prev?.filter((x) => x.id !== id) ?? null);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  // 고치기: 보낸 말을 입력창으로 돌려놓고 이 카드는 지운다
  const edit = async (t: ChatItem) => {
    await del(t.id);
    setText(t.text);
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const copy = (s: string) =>
    copyAnswer(s).then(
      () => toast('복사했어요'),
      () => toast('복사하지 못했어요'),
    );

  const I = items ?? [];
  const rv = I.filter((t) => t.status === 'REVIEW');

  // 승인함: 제목(AI 비서) 줄 오른쪽. 승인을 기다리는 일이 생기면 빨간 원에 숫자
  const head =
    slot &&
    createPortal(
      <button className="aibox-btn" onClick={() => setBoxOpen(true)} aria-label={`승인함${rv.length ? ` ${rv.length}건` : ''}`} title="승인함">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 13.5h4.2l1.6 2.6h6.4l1.6-2.6H21" />
          <path d="M5.2 6.6 3 13.5V19a1.5 1.5 0 0 0 1.5 1.5h15A1.5 1.5 0 0 0 21 19v-5.5l-2.2-6.9" />
          <path d="M8 10V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V10" />
          <path d="M10.5 6.5h3M10.5 9h3" />
        </svg>
        <span>승인함</span>
        {rv.length > 0 && <b className="aibox-n">{rv.length > 99 ? '99+' : rv.length}</b>}
      </button>,
      slot,
    );

  const box = boxOpen && (
    <div className="aibox-ov" onClick={() => setBoxOpen(false)}>
      <div className="aibox" role="dialog" aria-label="승인함" onClick={(e) => e.stopPropagation()}>
        <div className="aibox-h">
          <b className="grow">승인함{rv.length ? ` · ${rv.length}건` : ''}</b>
          <button className="btn sm ghost" onClick={() => setBoxOpen(false)} aria-label="닫기">
            ✕
          </button>
        </div>
        <div className="aibox-b">
          {rv.length ? (
            rv.map((t) => (
              <div key={t.id} className="card">
                <div className="row" style={{ alignItems: 'baseline' }}>
                  <b className="grow">{t.action?.title ?? t.text}</b>
                  <span className="xs mut">{timeLabel(t.createdAt)}</span>
                </div>
                <div className="sm mut" style={{ marginTop: 4 }}>
                  요청: {t.text}
                </div>
                {t.action && (
                  <div className="sm" style={{ marginTop: 8, whiteSpace: 'pre-wrap' }}>
                    {actionLines(t.action).join('\n')}
                  </div>
                )}
                <div className="row" style={{ marginTop: 12, gap: 6 }}>
                  <button className="btn pri sm" disabled={busy === t.id} onClick={() => run(t.id)}>
                    {busy === t.id ? '실행 중…' : '실행'}
                  </button>
                  <button
                    className="btn sm"
                    onClick={() => {
                      setBoxOpen(false);
                      void edit(t);
                    }}
                  >
                    고치기
                  </button>
                  <button className="btn sm ghost" onClick={() => del(t.id)}>
                    취소
                  </button>
                </div>
              </div>
            ))
          ) : (
            <div className="empty">승인을 기다리는 일이 없어요</div>
          )}
        </div>
      </div>
    </div>
  );

  let lastDay = '';
  return (
    <div className="chatwrap aichat">
      {head}
      {box}
      {!items ? (
        <SkChat n={2} label="대화를 불러오는 중" />
      ) : I.length ? (
        <div className="chat">
          {I.map((t) => {
            const d = kstDay(t.createdAt);
            const sep = d !== lastDay ? <div className="daysep">{dayLabel(d)}</div> : null;
            lastDay = d;
            return (
              <div key={t.id} className="col" style={{ gap: 14 }}>
                {sep}
                <div className="msg me">
                  <div className="bubble">
                    <div className="tx">{t.text}</div>
                  </div>
                </div>
                <div className={`msg ai${speakId === t.id ? ' speaking' : ''}`}>
                  <span className="mini3d">
                    <KCube size={28} spin={speakId === t.id || t.status === 'RUNNING'} />
                  </span>
                  <Answer t={t} busy={busy === t.id} onRun={run} onEdit={edit} onDel={del} onCopy={copy} />
                </div>
              </div>
            );
          })}
          <div ref={endRef} />
        </div>
      ) : (
        <div className="welcome">
          <KCube size={72} spin className="welcome-cube" />
          <h2>무엇이든 물어보세요</h2>
          <p>매출 · 발주 · 리뷰 · 일정부터 업계 뉴스까지, 적으면 바로 답해요</p>
        </div>
      )}
      <div className={`composer${kb !== null ? ' kbd' : ''}`} style={kb !== null ? { bottom: kb } : undefined}>
        <SpeakBar />
        <div className="chips">
          {CHIPS.map((c) => (
            <button key={c} className="chip" onClick={() => send(c)}>
              {c}
            </button>
          ))}
        </div>
        <div className="cmd">
          <input
            ref={inputRef}
            value={text}
            placeholder="대충 말하세요 · 예: 오창점 10월 매출 작년이랑 비교해줘"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void send(text);
            }}
          />
          {canVoice && (
            <button className={`ibtn ${hearing ? 'busy' : ''}`} title="말하기" aria-label="말하기" onClick={mic}>
              <Svg k="mic" s={18} />
            </button>
          )}
          <button className="ibtn send" title="보내기" onClick={() => send(text)}>
            <Svg k="up" s={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

function Answer({
  t,
  busy,
  onRun,
  onEdit,
  onDel,
  onCopy,
}: {
  t: ChatItem;
  busy: boolean;
  onRun: (id: string) => void;
  onEdit: (t: ChatItem) => void;
  onDel: (id: string) => void;
  onCopy: (s: string) => void;
}) {
  if (t.status === 'RUNNING')
    return (
      <div className="bubble">
        <span className="typing">
          <i />
          <i />
          <i />
        </span>
      </div>
    );
  if (t.status === 'REVIEW')
    return (
      <div className="bubble">
        <div className="tx">{t.answer}</div>
        {t.action && <div className="detail">{actionLines(t.action).join('\n')}</div>}
        <div className="acts2">
          <button className="btn sm acc" disabled={busy} onClick={() => onRun(t.id)}>
            {busy ? '실행 중…' : '실행'}
          </button>
          <button className="btn sm" onClick={() => onEdit(t)}>
            고치기
          </button>
          <button className="btn sm ghost" onClick={() => onDel(t.id)}>
            취소
          </button>
          <button className="btn sm ghost" onClick={() => onCopy([t.answer, t.action ? actionLines(t.action).join('\n') : ''].filter(Boolean).join('\n'))}>
            <Svg k="copy" s={13} />
            복사
          </button>
        </div>
      </div>
    );
  if (t.status === 'FAILED')
    return (
      <div className="bubble">
        <span className="red">처리하지 못했어요.</span> {t.answer}
        <div className="acts2">
          <button className="btn sm ghost" onClick={() => onEdit(t)}>
            다시 보내기
          </button>
        </div>
      </div>
    );
  const L = (t.answer ?? '').split('\n');
  const long = L.length > SHOW_LINES + 2;
  const say = long ? L.slice(0, SHOW_LINES).join('\n') : t.answer ?? '';
  const rest = long ? L.slice(SHOW_LINES).join('\n').trim() : '';
  return (
    <div className="bubble">
      <div className="ai-name">
        깍두기 <span>{timeOnly(t.createdAt)}</span>
      </div>
      <Rich text={say} />
      {t.link && (
        <div style={{ marginTop: 6 }}>
          <Link className="blu" href={t.link}>
            열기 ↗
          </Link>
        </div>
      )}
      {rest && (
        <details>
          <summary>자세히 보기 ▾</summary>
          <div className="detail">
            <Rich text={rest} />
          </div>
        </details>
      )}
      {t.sources.length > 0 && (
        <div className="srcs">
          {t.sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
              {s.title.slice(0, 34)}
            </a>
          ))}
        </div>
      )}
      <div className="acts2">
        <button className="btn sm ghost" onClick={() => onCopy(t.answer ?? '')}>
          <Svg k="copy" s={13} />
          복사
        </button>
      </div>
    </div>
  );
}

/** 복사: 앱 웹뷰 · http 에서 clipboard API 가 막히면 숨은 입력칸으로 */
async function copyAnswer(s: string) {
  try {
    await navigator.clipboard.writeText(s);
    return;
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = s;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none';
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, s.length);
  const ok = document.execCommand('copy');
  ta.remove();
  if (!ok) throw new Error('copy');
}

/** 깍두기가 말하는 동안 입력창 위에 뜨는 막대: 소리 물결 + 지금 읽는 문장 + 정지 */
function SpeakBar() {
  useVoice();
  const L = speechLines();
  useWake();
  // 깍두기 호출 대답(읽기 팝업 없이 읽는 것)만. 팝업으로 읽는 건 팝업에 닫기가 있다.
  // 깍두기 대화 막대(위쪽)가 떠 있으면 거기에 같이 보여 주므로 여기는 안 띄운다 (막대 하나로)
  if (!L.parts.length || L.done || !L.inline || wakeBarOn()) return null;
  const now = L.loading ? '목소리를 준비하고 있어요' : (L.parts[Math.max(0, L.idx)] ?? '').replace(/\*\*/g, '');
  return (
    <div className={`ai-speak${L.loading ? ' ld' : ''}`} role="status">
      <span className="ai-speak-wave" aria-hidden>
        {Array.from({ length: 5 }, (_, n) => (
          <i key={n} />
        ))}
      </span>
      <div className="ai-speak-tx">
        <b>깍두기가 말하는 중</b>
        <span>{now}</span>
      </div>
      <button className="ai-speak-stop" onClick={stopSpeak} aria-label="말하기 멈추기">
        <i />
        정지
      </button>
    </div>
  );
}

const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });

/** 대답 글을 읽기 좋게: 빈 줄로 문단, '- · • 1.' 로 시작하는 줄은 들여 쓴 목록, ':' 로 끝나는 짧은 줄은 소제목 */
function Rich({ text }: { text: string }) {
  const blocks = text.replace(/\r/g, '').trim().split(/\n{2,}/);
  return (
    <div className="rich">
      {blocks.map((b, i) => (
        <div key={i} className="rp">
          {b.split('\n').map((ln, j) => {
            const m = ln.match(/^\s*(?:[-•·*]|(\d+)[.)])\s+(.*)$/);
            if (m)
              return (
                <div key={j} className="rli">
                  <span className="rb">{m[1] ? `${m[1]}.` : '•'}</span>
                  <span>{m[2]}</span>
                </div>
              );
            const t = ln.replace(/\*\*/g, '');
            if (/^[^\s].{0,24}[:：]$/.test(t)) return <div key={j} className="rh">{t.replace(/[:：]$/, '')}</div>;
            return <div key={j}>{t || '\u00a0'}</div>;
          })}
        </div>
      ))}
    </div>
  );
}
