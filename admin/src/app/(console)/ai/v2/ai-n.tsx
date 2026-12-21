'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { ChatAction, ChatItem } from '@the-besir/shared';
import { Icon, Sk, SkWrap, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { dictate, useWake, wakeAvailable, wakeBarOn } from '@/components/wake';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { PHASE2 } from '@/lib/phase';
import { speechLines, stopSpeak, useVoice } from '../../_dash/voice';
import { AnswerBody, type AnsMode } from './answer-n';
import { usePhone } from '../../mkt/v2/mkt-ui';
import './ai-n.css';

/* =====================================================================
 * AI 비서 2차: "바로 물어보고, 깍두기가 준비해 둔 일을 놓치지 않게".
 *  - 화면 구성은 선택지 ai_lay (a 질문 위 · 답 카드 / b 대화창 / c 질문 목록 + 답)
 *  - 답 속 숫자 · 표를 보여 주는 방식은 선택지 ai_ans (answer-n.tsx)
 *  - 기능은 옛 화면(page.tsx AiChat)과 같다: 대화 불러오기 · 답 쓰는 중 1.5초마다 다시 읽기 · 보내기 · 말로 묻기 ·
 *    승인 대기 일 실행 / 고치기 / 취소 · 복사 · 다시 보내기 · 승인함 팝업 · 깍두기 호출(음성) 대답 표시 · ?q= · ?focus=
 * ===================================================================== */

/** 추천 질문 (옛 화면과 같은 순서. 실제 매장 이름 대신 데모 매장) */
const CHIPS = [
  '오늘 브리핑 해줘',
  '어제 리뷰 몇 개 달렸어?',
  '오늘 발주 안 한 매장 어디야?',
  PHASE2 ? '이번 달 미수금 얼마야?' : '이번 달 매출 어때?',
  '대전둔산점 매출 왜 떨어졌어?',
  '요즘 프랜차이즈 뉴스 있어?',
  '오늘 날씨 어때?',
];
/** 아무것도 묻지 않았을 때: 무엇을 물어볼 수 있는지 분야별로 하나씩 */
const EXAMPLES: [string, string][] = [
  ['매출', '동탄호수점 이번 주 매출 알려줘'],
  ['발주', '오늘 발주 안 한 매장 어디야?'],
  ['리뷰', '어제 리뷰 몇 개 달렸어?'],
  ['일정', '다음 주 화요일 오후 3시에 판교역점 점검 일정 잡아줘'],
  ['소식', '요즘 프랜차이즈 뉴스 있어?'],
];
const PLACEHOLDER = '대충 말해도 돼요 · 예: 동탄호수점 지난달 매출 작년이랑 비교해줘';

/* ---------- 날짜 · 시각 ---------- */
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3600e3).toISOString().slice(0, 10);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const mdw = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00+09:00`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DOW[d.getUTCDay()]})`;
};
function dayLabel(ymd: string) {
  if (ymd === kstDay(new Date().toISOString())) return '오늘';
  if (ymd === kstDay(new Date(Date.now() - 864e5).toISOString())) return '어제';
  return mdw(ymd);
}
const timeOnly = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Seoul' });
const shortDay = (iso: string) => {
  const d = kstDay(iso);
  return d === kstDay(new Date().toISOString()) ? timeOnly(iso) : `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
};
function byDay(L: ChatItem[]): [string, ChatItem[]][] {
  const out: [string, ChatItem[]][] = [];
  for (const t of L) {
    const d = kstDay(t.createdAt);
    const last = out[out.length - 1];
    if (last && last[0] === d) last[1].push(t);
    else out.push([d, [t]]);
  }
  return out;
}

/* ---------- 승인 대기 일 ---------- */
type CalAction = Extract<ChatAction, { kind: 'calendar' }>;
function whenOf(a: CalAction) {
  const [sd, st = ''] = a.start.split('T');
  if (a.allDay) return `${mdw(sd)} 종일`;
  if (!a.end) return `${mdw(sd)} ${st}`;
  const [ed, et = ''] = a.end.split('T');
  return `${mdw(sd)} ${st} ~ ${ed === sd ? et : `${mdw(ed)} ${et}`}`;
}
/** 복사할 때 쓰는 글 (옛 화면과 같은 모양) */
function actionLines(a: ChatAction): string[] {
  if (a.kind === 'order') return [`매장: ${a.storeName}`, ...a.items.map((i) => `- ${i.name} ${i.qty}`), ...(a.memo ? [`메모: ${a.memo}`] : [])];
  return [`제목: ${a.title}`, `시각: ${a.start.replace('T', ' ')}${a.end ? ` ~ ${a.end.replace('T', ' ')}` : ''}${a.allDay ? ' (종일)' : ''}`, ...(a.location ? [`장소: ${a.location}`] : [])];
}
const kindName = (a: ChatAction | null) => (a?.kind === 'calendar' ? '일정' : a?.kind === 'order' ? '발주' : '확인');
function actionSummary(a: ChatAction | null) {
  if (!a) return '';
  if (a.kind === 'order') return [...a.items.map((i) => `${i.name}\u00a0×\u00a0${i.qty}`), ...(a.memo ? [a.memo] : [])].join(' · ');
  return `${whenOf(a)}${a.location ? ` · ${a.location}` : ''}`;
}

/** 대답 아래 '○○ 화면에서 보기' */
const LINK_NAME: [RegExp, string][] = [
  [/^\/$/, '대시보드'],
  [/^\/sales/, '매출'],
  [/^\/mkt\/reply/, '리뷰 답글'],
  [/^\/mkt/, '마케팅'],
  [/^\/logi/, '발주'],
  [/^\/cal/, '캘린더'],
  [/^\/stores/, '매장'],
  [/^\/brief/, '오늘의 브리핑'],
  [/^\/acct/, '회계'],
  [/^\/sv/, '매장 점검'],
  [/^\/notice/, '점주 소통'],
  [/^\/contract/, '계약서'],
];
const linkText = (href: string) => {
  const n = LINK_NAME.find(([r]) => r.test(href.split('?')[0]))?.[1];
  return n ? `${n} 화면에서 보기` : '관련 화면 열기';
};

/** 복사: 앱 웹뷰 · http 에서 clipboard API 가 막히면 숨은 입력칸으로 (옛 화면과 같음) */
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

/* ---------- 화면 곳곳에서 쓰는 값 · 동작 ---------- */
interface Ctx {
  mode: AnsMode;
  busy: string | null;
  speakId: string | null;
  sel: string | null;
  text: string;
  setText: (s: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  canVoice: boolean;
  hearing: boolean;
  mic: () => void;
  send: (s: string) => void;
  run: (id: string) => void;
  del: (id: string) => void;
  edit: (t: ChatItem) => void;
  copy: (s: string) => void;
  jump: (id: string) => void;
  openBox: () => void;
}

/** 깍두기 표시: 주사위 한 면 (브랜드 표시. 그림자 · 빛 없이 평평하게) */
const Av = () => <span className="tb-ai-av" aria-hidden="true" />;

function StatusTag({ t, speaking }: { t: ChatItem; speaking?: boolean }) {
  if (speaking) return <span className="tb-lv tb-ai-lv-say">읽는 중</span>;
  if (t.status === 'RUNNING') return <span className="tb-lv">답 쓰는 중</span>;
  if (t.status === 'REVIEW') return <span className="tb-lv is-warn">승인 기다림</span>;
  if (t.status === 'FAILED') return <span className="tb-lv is-risk">처리 못 함</span>;
  return null;
}

function ActionView({ a }: { a: ChatAction }) {
  if (a.kind === 'order')
    return (
      <dl className="tb-ai-act">
        <div>
          <dt>매장</dt>
          <dd>{storeShort(a.storeName)}</dd>
        </div>
        <div>
          <dt>품목</dt>
          <dd>
            <ul>
              {a.items.map((i, k) => (
                <li key={k}>
                  <span>{i.name}</span>
                  <b>
                    <small>×</small>
                    {i.qty}
                  </b>
                </li>
              ))}
            </ul>
          </dd>
        </div>
        {a.memo ? (
          <div>
            <dt>메모</dt>
            <dd>{a.memo}</dd>
          </div>
        ) : null}
      </dl>
    );
  return (
    <dl className="tb-ai-act">
      <div>
        <dt>일정</dt>
        <dd>{a.title}</dd>
      </div>
      <div>
        <dt>언제</dt>
        <dd>{whenOf(a)}</dd>
      </div>
      {a.location ? (
        <div>
          <dt>어디</dt>
          <dd>{a.location}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function CopyBtn({ s, ctx }: { s: string; ctx: Ctx }) {
  return (
    <button type="button" className="tb-btn tb-btn-text tb-ai-copy" onClick={() => ctx.copy(s)}>
      <Icon name="copy" size={16} />
      복사
    </button>
  );
}

/** 대답 한 개 (상태별) */
function AnswerPart({ t, ctx, full }: { t: ChatItem; ctx: Ctx; full?: boolean }) {
  if (t.status === 'RUNNING')
    return (
      <div className="tb-ai-run">
        <p>깍두기가 답을 쓰고 있어요</p>
        <Sk w="72%" h={12} />
        <Sk w="48%" h={12} />
      </div>
    );
  if (t.status === 'FAILED')
    return (
      <>
        <div className="tb-ai-ans">
          <p className="tb-ai-p">
            <span className="tb-ai-fail">처리하지 못했어요.</span> {t.answer}
          </p>
        </div>
        <div className="tb-ai-acts">
          <button type="button" className="tb-btn" onClick={() => ctx.edit(t)}>
            <Icon name="refresh" size={16} />
            다시 보내기
          </button>
        </div>
      </>
    );
  if (t.status === 'REVIEW')
    return (
      <>
        {t.answer ? <AnswerBody text={t.answer} mode={ctx.mode} full /> : null}
        {t.action ? <ActionView a={t.action} /> : null}
        <div className="tb-ai-acts">
          <button type="button" className="tb-btn tb-btn-pri" disabled={ctx.busy === t.id} onClick={() => ctx.run(t.id)}>
            {ctx.busy === t.id ? '실행 중…' : '실행'}
          </button>
          <button type="button" className="tb-btn" onClick={() => ctx.edit(t)}>
            고치기
          </button>
          <button type="button" className="tb-btn tb-btn-text" onClick={() => ctx.del(t.id)}>
            취소
          </button>
          <span className="tb-grow" />
          <CopyBtn s={[t.answer, t.action ? actionLines(t.action).join('\n') : ''].filter(Boolean).join('\n')} ctx={ctx} />
        </div>
      </>
    );
  return (
    <>
      <AnswerBody text={t.answer ?? ''} mode={ctx.mode} full={full} />
      <div className="tb-ai-foot">
        {t.link ? (
          <Link className="tb-ai-go" href={t.link}>
            {linkText(t.link)}
            <Icon name="chevR" size={16} />
          </Link>
        ) : null}
        {t.sources.length ? (
          <span className="tb-ai-src">
            <span>출처</span>
            {t.sources.map((s) => (
              <a key={s.url} href={s.url} target="_blank" rel="noreferrer" title={s.title}>
                {s.title.slice(0, 34)}
              </a>
            ))}
          </span>
        ) : null}
        <span className="tb-grow" />
        <CopyBtn s={t.answer ?? ''} ctx={ctx} />
      </div>
    </>
  );
}

/** 질문 하나와 대답 (카드). detail 은 C 구성의 오른쪽 큰 칸 */
function QaCard({ t, ctx, detail }: { t: ChatItem; ctx: Ctx; detail?: boolean }) {
  const speaking = ctx.speakId === t.id;
  return (
    <article
      id={`qa-${t.id}`}
      className={`tb-ai-qa ${speaking ? 'is-say' : ''} ${!detail && ctx.sel === t.id ? 'is-sel' : ''} ${detail ? 'is-detail' : ''}`}
      aria-label={t.text}
    >
      <header className="tb-ai-qa-h">
        <h3>{t.text}</h3>
        <StatusTag t={t} speaking={speaking} />
        <time dateTime={t.createdAt}>{detail ? `${dayLabel(kstDay(t.createdAt))} ${timeOnly(t.createdAt)}` : timeOnly(t.createdAt)}</time>
      </header>
      <div className="tb-ai-qa-b">
        <Av />
        <div className="tb-ai-qa-c">
          <AnswerPart t={t} ctx={ctx} full={detail} />
        </div>
      </div>
    </article>
  );
}

/** 대화창 모양 (B): 내 말은 오른쪽 작은 말풍선, 깍두기 대답은 왼쪽 글 */
function ChatPair({ t, ctx }: { t: ChatItem; ctx: Ctx }) {
  const speaking = ctx.speakId === t.id;
  return (
    <div id={`qa-${t.id}`} className={`tb-ai-pair ${speaking ? 'is-say' : ''} ${ctx.sel === t.id ? 'is-sel' : ''}`}>
      <p className="tb-ai-mine">{t.text}</p>
      <div className="tb-ai-it">
        <Av />
        <div className="tb-ai-it-c">
          <p className="tb-ai-who">
            깍두기
            <time dateTime={t.createdAt}>{timeOnly(t.createdAt)}</time>
            <StatusTag t={t} speaking={speaking} />
          </p>
          <AnswerPart t={t} ctx={ctx} />
        </div>
      </div>
    </div>
  );
}

/* ---------- 묻는 칸 ---------- */
function SpeakBarN() {
  useVoice();
  const L = speechLines();
  useWake();
  // 깍두기 호출 대답(읽기 팝업 없이 읽는 것)만. 깍두기 대화 막대(위쪽)가 떠 있으면 거기에 같이 보여 주므로 여기는 안 띄운다 (옛 화면과 같음)
  if (!L.parts.length || L.done || !L.inline || wakeBarOn()) return null;
  const now = L.loading ? '목소리를 준비하고 있어요' : (L.parts[Math.max(0, L.idx)] ?? '').replace(/\*\*/g, '');
  return (
    <div className={`tb-ai-say ${L.loading ? 'is-ld' : ''}`} role="status">
      <span className="tb-ai-say-w" aria-hidden="true">
        {Array.from({ length: 5 }, (_, n) => (
          <i key={n} />
        ))}
      </span>
      <div className="tb-ai-say-t">
        <b>깍두기가 말하는 중</b>
        <span>{now}</span>
      </div>
      <button type="button" className="tb-btn tb-ai-sm" onClick={stopSpeak} aria-label="말하기 멈추기">
        <i className="tb-ai-stop" aria-hidden="true" />
        정지
      </button>
    </div>
  );
}

function AskBox({ ctx, dock, tools }: { ctx: Ctx; dock?: boolean; tools?: ReactNode }) {
  return (
    <section className={`tb-panel tb-ai-ask ${dock ? 'is-dock' : ''}`} aria-label="깍두기에게 물어보기">
      {tools ? <div className="tb-ai-tools">{tools}</div> : null}
      {!dock ? (
        <header className="tb-sec-h">
          <h2>깍두기에게 물어보기</h2>
          <p>{ctx.canVoice ? 'Enter로 보내요 · 마이크를 누르면 말로 물어요' : 'Enter로 보내요'}</p>
        </header>
      ) : null}
      <SpeakBarN />
      <div className={`tb-ai-q ${ctx.hearing ? 'is-hear' : ''}`}>
        <input
          ref={ctx.inputRef}
          value={ctx.text}
          placeholder={ctx.hearing ? '듣고 있어요. 말씀해 주세요' : PLACEHOLDER}
          aria-label="깍두기에게 물어볼 말"
          onChange={(e) => ctx.setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.nativeEvent.isComposing) ctx.send(ctx.text);
          }}
        />
        {ctx.canVoice ? (
          <button type="button" className={`tb-ai-mic ${ctx.hearing ? 'is-on' : ''}`} onClick={ctx.mic} aria-label="말로 묻기" title="말로 묻기">
            <Icon name="mic" size={20} />
          </button>
        ) : null}
        <button type="button" className="tb-ai-send" onClick={() => ctx.send(ctx.text)} aria-label="보내기" title="보내기" disabled={!ctx.text.trim()}>
          <Icon name="up" size={20} />
        </button>
      </div>
      <div className="tb-ai-sug" role="group" aria-label="추천 질문">
        {!dock ? <p className="tb-ai-sug-l">이런 걸 물어볼 수 있어요</p> : null}
        {CHIPS.map((c) => (
          <button key={c} type="button" className="tb-ai-chip" onClick={() => ctx.send(c)}>
            {c}
          </button>
        ))}
      </div>
    </section>
  );
}

/* ---------- 승인 기다리는 일 · 지난 질문 ---------- */
function Approvals({ rv, ctx, max = 3 }: { rv: ChatItem[]; ctx: Ctx; max?: number }) {
  return (
    <section className="tb-panel tb-ai-apv" aria-label="승인 기다리는 일">
      <header className="tb-sec-h">
        <h2>승인 기다리는 일</h2>
        <p>{rv.length ? `${rv.length}건` : '없어요'}</p>
        {rv.length > max ? (
          <div className="tb-sec-a">
            <button type="button" className="tb-btn tb-btn-text" onClick={ctx.openBox}>
              모두 보기
              <Icon name="chevR" size={16} />
            </button>
          </div>
        ) : null}
      </header>
      {rv.length ? (
        <ul className="tb-ai-apv-l">
          {rv.slice(0, max).map((t) => (
            <li key={t.id}>
              <p className="tb-ai-apv-t">
                <span className="tb-lv is-warn">{kindName(t.action)}</span>
                <button type="button" onClick={() => ctx.jump(t.id)} title={`${t.action?.title ?? t.text} · 이 대화로 가기`}>
                  {t.action?.title ?? t.text}
                </button>
              </p>
              <p className="tb-ai-apv-d">{actionSummary(t.action)}</p>
              <div className="tb-ai-apv-a">
                <button type="button" className="tb-btn tb-btn-pri tb-ai-sm" disabled={ctx.busy === t.id} onClick={() => ctx.run(t.id)}>
                  {ctx.busy === t.id ? '실행 중…' : '실행'}
                </button>
                <button type="button" className="tb-btn tb-ai-sm" onClick={() => ctx.edit(t)}>
                  고치기
                </button>
                <button type="button" className="tb-btn tb-btn-text" onClick={() => ctx.del(t.id)}>
                  취소
                </button>
                <span className="tb-grow" />
                <time dateTime={t.createdAt}>{shortDay(t.createdAt)}</time>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-ai-none">깍두기가 대신 만들어 둔 발주 · 일정이 생기면 여기서 바로 실행해요.</p>
      )}
    </section>
  );
}

function History({ L, ctx }: { L: ChatItem[]; ctx: Ctx }) {
  return (
    <section className="tb-panel tb-ai-his" aria-label="지난 질문">
      <header className="tb-sec-h">
        <h2>지난 질문</h2>
        <p>{L.length}개</p>
      </header>
      <div className="tb-ai-his-b">
        {byDay(L).map(([d, G]) => (
          <div key={d} className="tb-ai-his-g">
            <p className="tb-ai-his-d">{dayLabel(d)}</p>
            {G.map((t) => (
              <button key={t.id} type="button" className="tb-ai-his-r" title={t.text} aria-current={ctx.sel === t.id ? 'true' : undefined} onClick={() => ctx.jump(t.id)}>
                <span className="t">{t.text}</span>
                {t.status === 'REVIEW' ? (
                  <span className="tb-lv is-warn">승인</span>
                ) : t.status === 'FAILED' ? (
                  <span className="tb-lv is-risk">실패</span>
                ) : t.status === 'RUNNING' ? (
                  <span className="tb-lv">쓰는 중</span>
                ) : null}
              </button>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- 비어 있음 · 불러오는 중 · 오류 ---------- */
function Welcome({ ctx }: { ctx: Ctx }) {
  return (
    <section className="tb-panel tb-ai-empty">
      <Av />
      <h2>아직 물어본 것이 없어요</h2>
      <p>매출 · 발주 · 리뷰 · 일정부터 업계 소식까지, 적으면 바로 답해요. 발주 넣기 · 일정 잡기처럼 바꾸는 일은 실행 전에 한 번 더 확인해요.</p>
      <ul className="tb-ai-ex">
        {EXAMPLES.map(([k, q]) => (
          <li key={k}>
            <span>{k}</span>
            <button type="button" onClick={() => ctx.send(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 불러오는 동안에도 묻는 칸은 진짜로 둔다 (바로 적을 수 있게). 대화 · 오른쪽만 뼈대 */
function LoadingN({ lay, ask }: { lay: string; ask: ReactNode }) {
  const cards = (
    <SkWrap label="대화를 불러오는 중" className="tb-ai-skw">
      {[0, 1].map((k) => (
        <div key={k} className="tb-panel tb-ai-sk">
          <Sk w="44%" h={18} />
          <Sk w="92%" h={12} />
          <Sk w="76%" h={12} />
          <Sk w="58%" h={12} />
        </div>
      ))}
    </SkWrap>
  );
  const side = (
    <div className="tb-ai-side" aria-hidden="true">
      <div className="tb-panel tb-ai-sk">
        <Sk w={132} h={18} />
        <Sk h={72} />
        <Sk h={72} />
      </div>
    </div>
  );
  if (lay === 'b')
    return (
      <div className="tb-ai-grid is-chat">
        <div className="tb-ai-main">
          {cards}
          {ask}
        </div>
        {side}
      </div>
    );
  return (
    <div className={`tb-ai-grid ${lay === 'c' ? 'is-mail' : ''}`}>
      {lay === 'c' ? side : null}
      <div className="tb-ai-main">
        {ask}
        {cards}
      </div>
      {lay === 'c' ? null : side}
    </div>
  );
}

/* ---------- 팝업: 승인함 ---------- */
function ApvBox({ rv, ctx, onClose }: { rv: ChatItem[]; ctx: Ctx; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', f);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', f);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  // 본문 밖(body)에 띄운다. 'tb' 를 붙여 공용 버튼 모양이 그대로 오게
  return createPortal(
    <div className="tb tb-ai-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tb-ai-drw" role="dialog" aria-modal="true" aria-label="승인함">
        <header className="tb-ai-drw-h">
          <h2>승인함</h2>
          <p>{rv.length ? `${rv.length}건 기다려요` : '비어 있어요'}</p>
          <button ref={closeRef} type="button" className="tb-ai-x" onClick={onClose} aria-label="닫기">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <p className="tb-ai-drw-s">깍두기가 대신 만들어 둔 일이에요. 맞으면 실행, 바꿀 게 있으면 고치기를 눌러요.</p>
        <div className="tb-ai-drw-b">
          {rv.length ? (
            rv.map((t) => (
              <article key={t.id} className="tb-ai-drw-c">
                <header>
                  <span className="tb-lv is-warn">{kindName(t.action)}</span>
                  <h3>{t.action?.title ?? t.text}</h3>
                  <time dateTime={t.createdAt}>
                    {dayLabel(kstDay(t.createdAt))} {timeOnly(t.createdAt)}
                  </time>
                </header>
                <p className="tb-ai-drw-q">요청 · {t.text}</p>
                {t.action ? <ActionView a={t.action} /> : null}
                <div className="tb-ai-acts">
                  <button type="button" className="tb-btn tb-btn-pri" disabled={ctx.busy === t.id} onClick={() => ctx.run(t.id)}>
                    {ctx.busy === t.id ? '실행 중…' : '실행'}
                  </button>
                  <button type="button" className="tb-btn" onClick={() => ctx.edit(t)}>
                    고치기
                  </button>
                  <button type="button" className="tb-btn tb-btn-text" onClick={() => ctx.del(t.id)}>
                    취소
                  </button>
                </div>
              </article>
            ))
          ) : (
            <p className="tb-ai-none">승인을 기다리는 일이 없어요.</p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- 팝업: 지난 질문 (D) ---------- */
function HisBox({ L, ctx, onClose }: { L: ChatItem[]; ctx: Ctx; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', f);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', f);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return createPortal(
    <div className="tb tb-ai-ov" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="tb-ai-drw" role="dialog" aria-modal="true" aria-label="지난 질문">
        <header className="tb-ai-drw-h">
          <h2>지난 질문</h2>
          <p>{L.length}개</p>
          <button ref={closeRef} type="button" className="tb-ai-x" onClick={onClose} aria-label="닫기">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>
        <p className="tb-ai-drw-s">누르면 대화의 그 자리로 가요.</p>
        <div className="tb-ai-drw-b is-his">
          {byDay(L).map(([d, G]) => (
            <div key={d} className="tb-ai-his-g">
              <p className="tb-ai-his-d">{dayLabel(d)}</p>
              {G.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="tb-ai-his-r"
                  title={t.text}
                  onClick={() => {
                    onClose();
                    ctx.jump(t.id);
                  }}
                >
                  <span className="t">{t.text}</span>
                  {t.status === 'REVIEW' ? (
                    <span className="tb-lv is-warn">승인</span>
                  ) : t.status === 'FAILED' ? (
                    <span className="tb-lv is-risk">실패</span>
                  ) : t.status === 'RUNNING' ? (
                    <span className="tb-lv">쓰는 중</span>
                  ) : null}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ---------- B: 대화창 아래 입력칸이 개발용 막대(시안 · 선택지)에 가리지 않게 ---------- */
function useDockGap(on: boolean) {
  const [gap, setGap] = useState(16);
  useEffect(() => {
    if (!on) return;
    const f = () => {
      let top = window.innerHeight;
      // 개발 막대가 화면 아래에 있을 때만 그 위로 띄운다 (끌어서 위로 옮겼으면 무시)
      document.querySelectorAll<HTMLElement>('.tb-optp, .tb-skinsw').forEach((e) => {
        const r = e.getBoundingClientRect();
        if (r.height && r.bottom > window.innerHeight - 120 && r.top < top) top = r.top;
      });
      setGap(Math.max(16, Math.ceil((window.innerHeight - top + 12) / 4) * 4));
      // 바닥 띠(A)의 윗선 · 흰 바탕을 본문 영역 좌우 끝까지 늘릴 수 있게 거리를 적어 둔다
      const main = document.querySelector('.tb-main')?.getBoundingClientRect();
      document.querySelectorAll<HTMLElement>('.tb-ai-dock').forEach((d) => {
        if (!main) return;
        const r = d.getBoundingClientRect();
        d.style.setProperty('--dock-l', `${Math.round(r.left - main.left)}px`);
        d.style.setProperty('--dock-r', `${Math.round(main.right - r.right)}px`);
      });
    };
    const ts = [0, 300, 1200].map((ms) => setTimeout(f, ms));
    window.addEventListener('resize', f);
    window.addEventListener('tb:opt', f);
    window.addEventListener('tb:skin', f);
    window.addEventListener('tb:optp', f);
    return () => {
      window.removeEventListener('tb:optp', f);
      ts.forEach(clearTimeout);
      window.removeEventListener('resize', f);
      window.removeEventListener('tb:opt', f);
      window.removeEventListener('tb:skin', f);
    };
  }, [on]);
  return gap;
}

/* ---------- C: 질문 목록 ---------- */
type Filter = 'all' | 'rv' | 'fail';
function QList({ L, ctx, cur }: { L: ChatItem[]; ctx: Ctx; cur: string | null }) {
  const [f, setF] = useState<Filter>('all');
  const nRv = L.filter((t) => t.status === 'REVIEW').length;
  const nFail = L.filter((t) => t.status === 'FAILED').length;
  const shown = L.filter((t) => (f === 'rv' ? t.status === 'REVIEW' : f === 'fail' ? t.status === 'FAILED' : true));
  const pre = (t: ChatItem) =>
    t.status === 'RUNNING'
      ? '답을 쓰고 있어요'
      : (t.status === 'REVIEW' ? actionSummary(t.action) || t.answer : t.answer ?? '')?.replace(/\*\*/g, '').split('\n').find((l) => l.trim()) ?? '';
  return (
    <section className="tb-panel tb-ai-ql" aria-label="질문 목록">
      <header className="tb-sec-h">
        <h2>질문 기록</h2>
        <p>{L.length}개</p>
      </header>
      <div className="tb-chips" role="group" aria-label="거르기">
        {(
          [
            ['all', `전체 ${L.length}`],
            ['rv', `승인 기다림 ${nRv}`],
            ['fail', `처리 못 함 ${nFail}`],
          ] as [Filter, string][]
        ).map(([k, l]) => (
          <button key={k} type="button" className="tb-chip" aria-pressed={f === k} onClick={() => setF(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="tb-ai-ql-b">
        {shown.length ? (
          byDay(shown).map(([d, G]) => (
            <div key={d}>
              <p className="tb-ai-his-d">{dayLabel(d)}</p>
              {G.map((t) => (
                <button key={t.id} type="button" className="tb-ai-ql-r" title={t.text} aria-current={cur === t.id ? 'true' : undefined} onClick={() => ctx.jump(t.id)}>
                  <span className="t">{t.text}</span>
                  <time dateTime={t.createdAt}>{timeOnly(t.createdAt)}</time>
                  <span className="p">{pre(t)}</span>
                  <StatusTag t={t} speaking={ctx.speakId === t.id} />
                </button>
              ))}
            </div>
          ))
        ) : (
          <p className="tb-ai-none">{f === 'rv' ? '승인을 기다리는 일이 없어요.' : '처리하지 못한 질문이 없어요.'}</p>
        )}
      </div>
    </section>
  );
}

/* =====================================================================
 * 화면
 * ===================================================================== */
export function AiN() {
  const router = useRouter();
  const sp = useSearchParams();
  const q = sp.get('q');
  const focus = sp.get('focus');
  const lay = useOption('ai_lay') as 'a' | 'b' | 'c' | 'd';
  /** B · D 는 메신저처럼 아래에서 위로 쌓이는 대화 */
  const chat = lay === 'b' || lay === 'd';
  const [hisOpen, setHisOpen] = useState(false);
  /** D 에서 승인함 · 지난 질문 버튼 자리 (2차 검토: 화면을 내려도 늘 누를 수 있게, 모바일도) */
  const toolsPc = useOption('ai_tools') as 'a' | 'b';
  /** 폰은 따로 고른다 (7차 검토 메모: '위 고정 막대로 가자 여긴') */
  const toolsM = useOption('m_ai_tools') as 'a' | 'b';
  const phone = usePhone();
  const tools = phone ? toolsM : toolsPc;
  /** 묻는 칸 초점 선 (2차 검토 메모: 연한 선 말고 더 진하게) */
  const qFocus = useOption('ai_focus');
  /** D 아래 묻는 칸 모양 (3차 검토 메모: '어색하게 잘려 있는 느낌, 다른 시안 여러 개') */
  const dockFace = useOption('ai_dock');
  const dockLine = useOption('ai_dock_line');
  const mode = useOption('ai_ans') as AnsMode;
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById('top-acts')), []);

  const [items, setItems] = useState<ChatItem[] | null>(null);
  const [err, setErr] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [boxOpen, setBoxOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    () =>
      api<ChatItem[]>('ai/chat').then((r) => {
        setItems(r);
        setErr('');
      }),
    [],
  );
  const first = useCallback(() => {
    setErr('');
    load().catch((e: Error) => setErr(e.message));
  }, [load]);
  useEffect(first, [first]);
  // 깍두기 호출(음성)로 보낸 말 · 실행도 바로 보이게
  useEffect(() => {
    const f = () => void load().catch(() => {});
    window.addEventListener('kk-ai-chat', f);
    return () => window.removeEventListener('kk-ai-chat', f);
  }, [load]);
  useWake();

  // 그 대화로 가기: A · B 는 그 자리로 내리고, C 는 오른쪽 칸에 띄운다
  const jumpTo = useCallback((id: string, smooth = true) => {
    setSel(id);
    requestAnimationFrame(() => document.getElementById(`qa-${id}`)?.scrollIntoView({ block: 'center', behavior: smooth ? 'smooth' : 'auto' }));
  }, []);

  // 깍두기 호출 → 대화로 넘어옴: 그 대답으로 가고, 읽는 동안 '읽는 중' 표시 (wake.tsx chatFocus)
  const [speakId, setSpeakId] = useState<string | null>(null);
  useEffect(() => {
    const f = (e: Event) => {
      const d = (e as CustomEvent<{ id: string | null; speaking: boolean }>).detail;
      setSpeakId(d.speaking ? d.id : null);
      if (!d.id) return;
      const id = d.id;
      setTimeout(() => jumpTo(id), 80);
    };
    window.addEventListener('kk-ai-focus', f);
    return () => window.removeEventListener('kk-ai-focus', f);
  }, [jumpTo]);

  const [canVoice, setCanVoice] = useState(false);
  useEffect(() => setCanVoice(wakeAvailable()), []);

  const send = useCallback(async (raw: string) => {
    const t = raw.trim();
    if (!t) return;
    setText('');
    try {
      const it = await api<ChatItem>('ai/chat', { body: { text: t } });
      setItems((prev) => [...(prev ?? []), it]);
      setSel(it.id);
    } catch (e) {
      toast((e as Error).message);
      setText(t);
    }
  }, []);

  // 입력창 마이크: 받아 적어 입력창에 넣고 바로 보낸다 (옛 화면과 같음)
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

  // 스크롤: B(대화창)는 늘 최신 대화(맨 아래)부터, A · C 는 맨 위(묻는 칸)부터
  const toEnd = (smooth: boolean) => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  const lastLen = useRef(0);
  useEffect(() => {
    if (!items || items.length === lastLen.current) return;
    const grew = items.length > lastLen.current;
    const firstLoad = lastLen.current === 0;
    lastLen.current = items.length;
    if (chat) {
      if (!firstLoad) return void requestAnimationFrame(() => toEnd(true));
      const ts = [0, 60, 200, 450, 900].map((ms) => setTimeout(() => toEnd(false), ms));
      return () => ts.forEach(clearTimeout);
    }
    if (grew && !firstLoad) {
      const id = items[items.length - 1].id;
      requestAnimationFrame(() => document.getElementById(`qa-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
  }, [items, chat]);
  // 구성을 바꾸면 그 구성의 시작 자리로
  const laid = useRef(lay);
  useEffect(() => {
    if (laid.current === lay) return;
    laid.current = lay;
    if (chat) {
      const ts = [0, 120, 400].map((ms) => setTimeout(() => toEnd(false), ms));
      return () => ts.forEach(clearTimeout);
    }
    window.scrollTo({ top: 0 });
  }, [lay, chat]);

  // 주소의 focus · q 만 지운다 (시안 · 선택지 값은 남긴다)
  const clean = useCallback(() => {
    const u = new URL(window.location.href);
    u.searchParams.delete('focus');
    u.searchParams.delete('q');
    const s = u.searchParams.toString();
    router.replace(`/ai${s ? `?${s}` : ''}`, { scroll: false });
  }, [router]);
  // 사이드바 '깍두기 문의': 입력창에 바로 적게.
  // 다른 화면에서 넘어오면 대화를 불러오는 동안의 칸은 곧 바뀌므로, 불러온 뒤의 입력창에 놓는다
  const wantFocus = useRef(false);
  const ready = items !== null;
  useEffect(() => {
    if (!focus) return;
    wantFocus.current = true;
    clean();
  }, [focus, clean]);
  useEffect(() => {
    if (!wantFocus.current || !ready) return;
    wantFocus.current = false;
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [ready, focus]);
  // 홈의 '깍두기에게 물어보세요'에서 넘어온 말(?q=)은 한 번만 보낸다
  const sentQ = useRef(false);
  useEffect(() => {
    if (!q || sentQ.current) return;
    sentQ.current = true;
    clean();
    void send(q);
  }, [q, clean, send]);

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
    setBoxOpen(false);
    await del(t.id);
    setText(t.text);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };
  const copy = (s: string) =>
    copyAnswer(s).then(
      () => toast('복사했어요'),
      () => toast('복사하지 못했어요'),
    );

  const dockGap = useDockGap(chat);
  const I = items ?? [];
  const rv = I.filter((t) => t.status === 'REVIEW');
  const desc = [...I].reverse();
  const closeBox = useCallback(() => setBoxOpen(false), []);
  const closeHis = useCallback(() => setHisOpen(false), []);

  const ctx: Ctx = {
    mode,
    busy,
    speakId,
    sel,
    text,
    setText,
    inputRef,
    canVoice,
    hearing,
    mic: () => void mic(),
    send: (s) => void send(s),
    run: (id) => void run(id),
    del: (id) => void del(id),
    edit: (t) => void edit(t),
    copy: (s) => void copy(s),
    jump: (id) => jumpTo(id),
    openBox: () => setBoxOpen(true),
  };

  // 승인함: 제목 줄 오른쪽. 승인을 기다리는 일이 있으면 숫자
  const boxBtn = (
    <button type="button" className="tb-btn tb-ai-boxbtn" onClick={() => setBoxOpen(true)} aria-label={`승인함${rv.length ? ` ${rv.length}건` : ''}`}>
      <Icon name="approvals" size={16} />
      승인함
      {rv.length ? <span className="tb-ai-cnt">{rv.length > 99 ? '99+' : rv.length}</span> : null}
    </button>
  );
  // D: 오른쪽 칸을 없애고 승인함 · 지난 질문을 늘 보이는 자리(아래 묻는 칸 또는 위 고정 막대)에 둔다
  const toolBtns = (
    <>
      <button type="button" className="tb-btn is-s tb-ai-tool" onClick={() => setHisOpen(true)} disabled={!I.length}>
        <Icon name="ask" size={16} />
        지난 질문
      </button>
      <button type="button" className="tb-btn is-s tb-ai-tool" onClick={() => setBoxOpen(true)} aria-label={`승인함${rv.length ? ` ${rv.length}건` : ''}`}>
        <Icon name="approvals" size={16} />
        승인함
        {rv.length ? <span className="tb-ai-cnt">{rv.length > 99 ? '99+' : rv.length}</span> : null}
      </button>
    </>
  );
  const head = slot && lay !== 'd' ? createPortal(boxBtn, slot) : null;

  let body: ReactNode;
  if (!items)
    // 지난 대화를 못 불러와도 묻는 칸은 그대로 둔다 (새로 묻는 건 따로 보내져서)
    body = err ? (
      <div className="tb-ai-main">
        <AskBox ctx={ctx} />
        <section className="tb-panel tb-ai-err" role="alert">
          <h2>지난 대화를 불러오지 못했어요</h2>
          <p>{err} 새로 묻는 건 위 칸에서 바로 보낼 수 있어요.</p>
          <button type="button" className="tb-btn" onClick={first}>
            <Icon name="refresh" size={16} />
            다시 불러오기
          </button>
        </section>
      </div>
    ) : (
      <LoadingN
        lay={lay}
        ask={
          chat ? (
            <div className="tb-ai-dock" style={{ bottom: dockGap, marginBottom: Math.max(0, dockGap - 96) }}>
              <AskBox ctx={ctx} dock />
            </div>
          ) : (
            <AskBox ctx={ctx} />
          )
        }
      />
    );
  else if (lay === 'd')
    // D 대화 (검토 메모 2026-12-19: '원본처럼 에이전트랑 대화하는 화면 · 승인 기다리는 일 같은 건 다른 버튼으로')
    body = (
      <div className={`tb-ai-solo is-tools-${tools} ${I.length ? '' : 'is-empty'}`} data-dock={dockFace} data-dline={dockLine}>
        {tools === 'b' ? (
          <div className="tb-ai-topbar" role="toolbar" aria-label="대화 도구">
            <span>깍두기와 대화</span>
            {toolBtns}
          </div>
        ) : null}
        {I.length ? (
          <section className="tb-ai-chat" aria-label="대화">
            {byDay(I).map(([d, G]) => (
              <div key={d} className="tb-ai-chat-g">
                <p className="tb-ai-sep">
                  <span>{dayLabel(d)}</span>
                </p>
                {G.map((t) => (
                  <ChatPair key={t.id} t={t} ctx={ctx} />
                ))}
              </div>
            ))}
          </section>
        ) : (
          <Welcome ctx={ctx} />
        )}
        <div className="tb-ai-dock" style={{ bottom: dockGap, marginBottom: Math.max(0, dockGap - 96), ['--dock-gap' as string]: `${dockGap}px` }}>
          <AskBox ctx={ctx} dock tools={tools === 'a' ? toolBtns : undefined} />
        </div>
      </div>
    );
  else if (lay === 'b')
    body = (
      <div className="tb-ai-grid is-chat">
        <div className="tb-ai-main">
          {I.length ? (
            <section className="tb-panel tb-ai-chat" aria-label="대화">
              {byDay(I).map(([d, G]) => (
                <div key={d} className="tb-ai-chat-g">
                  <p className="tb-ai-sep">
                    <span>{dayLabel(d)}</span>
                  </p>
                  {G.map((t) => (
                    <ChatPair key={t.id} t={t} ctx={ctx} />
                  ))}
                </div>
              ))}
            </section>
          ) : (
            <Welcome ctx={ctx} />
          )}
          {/* 맨 끝까지 내려도 개발용 막대 위에 오게 아래 여백을 막대 높이만큼 */}
          <div className="tb-ai-dock" style={{ bottom: dockGap, marginBottom: Math.max(0, dockGap - 96) }}>
            <AskBox ctx={ctx} dock />
          </div>
        </div>
        <aside className="tb-ai-side">
          <Approvals rv={rv} ctx={ctx} />
          {I.length ? <History L={desc} ctx={ctx} /> : null}
        </aside>
      </div>
    );
  else if (lay === 'c') {
    const cur = I.find((t) => t.id === sel) ?? desc[0] ?? null;
    body = (
      <div className="tb-ai-grid is-mail">
        <aside className="tb-ai-side">{I.length ? <QList L={desc} ctx={ctx} cur={cur?.id ?? null} /> : <Approvals rv={rv} ctx={ctx} />}</aside>
        <div className="tb-ai-main">
          <AskBox ctx={ctx} />
          {cur ? <QaCard key={cur.id} t={cur} ctx={ctx} detail /> : <Welcome ctx={ctx} />}
        </div>
      </div>
    );
  } else
    body = (
      <div className="tb-ai-grid">
        <div className="tb-ai-main">
          <AskBox ctx={ctx} />
          {I.length ? (
            byDay(desc).map(([d, G]) => (
              <section key={d} className="tb-ai-day" aria-label={dayLabel(d)}>
                <h2 className="tb-ai-day-h">
                  {dayLabel(d)}
                  <span>{G.length}개</span>
                </h2>
                {G.map((t) => (
                  <QaCard key={t.id} t={t} ctx={ctx} />
                ))}
              </section>
            ))
          ) : (
            <Welcome ctx={ctx} />
          )}
        </div>
        <aside className="tb-ai-side">
          <Approvals rv={rv} ctx={ctx} />
          {I.length ? <History L={desc} ctx={ctx} /> : null}
        </aside>
      </div>
    );

  return (
    <div className={`tb-stack tb-ai is-${lay}`} data-focus={qFocus}>
      {head}
      {boxOpen ? <ApvBox rv={rv} ctx={ctx} onClose={closeBox} /> : null}
      {hisOpen ? <HisBox L={desc} ctx={ctx} onClose={closeHis} /> : null}
      {body}
    </div>
  );
}
