'use client';

import { useEffect, useState } from 'react';
import { Icon, Sk, SkWrap } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import './me-n.css';

/* =====================================================================
 * 내 설정 › AI 사용량 2차 (skin n). 기능 · 데이터는 옛 화면(usage-tab.tsx)과 같다.
 *  - 맨 위: 이번 달 API로 치면 얼마인지(큰 숫자) + 날짜별 막대 (막대에 올리면 그날 값)
 *  - 아래: 누가 · 어떤 일에 · 어떤 모델로 썼는지 비율 막대. 토큰 수는 '토큰까지 보기'로
 * ===================================================================== */

interface Sum {
  n: number;
  input: number;
  output: number;
  cache: number;
  cacheWrite: number;
  usd: number;
  estimated: number;
}
interface Usage {
  days: number;
  today: string;
  krw: number;
  total: Sum;
  today_: Sum;
  month: Sum & { projectedUsd: number };
  byTask: (Sum & { key: string })[];
  byModel: (Sum & { key: string })[];
  byUser: (Sum & { key: string; name: string })[];
  byDay: { date: string; n: number; usd: number }[];
  avgSec: number | null;
  jobs: { done: number; failed: number; queued: number };
  limit: { n: number; last: string | null; pausedNow: boolean; until: string | null };
  lastLocal: string | null;
  tts?: { on: boolean; month: string; tiers: { tier: string; label: string; free: number; used: number }[] };
}

const TASK: Record<string, string> = {
  chat: 'AI 비서 대화',
  office: '업무 지시 (AI 본사)',
  consult: '깍두기 상담',
  'review.reply-draft': '리뷰 답글 초안',
  'comment.reply-draft': '댓글 답글 초안',
  'review.analysis': 'AI 리뷰 분석',
  'briefing.summary': '브리핑 요약',
  'report.summary': '리포트 요약',
  'post.caption': '게시물 문구',
};

const fmt = (n: number) => Math.round(n).toLocaleString('ko-KR');
const tok = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n));
const hm = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' }) : '';
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const md = (ymd: string) => {
  const d = new Date(`${ymd}T12:00:00+09:00`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 (${DOW[d.getUTCDay()]})`;
};
const mdShort = (ymd: string) => `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;

type Dim = 'user' | 'task' | 'model';

function DayBars({ d, won }: { d: Usage; won: (usd: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const L = d.byDay;
  const max = Math.max(...L.map((x) => x.usd), 0.0001);
  const cur = L[at ?? L.length - 1];
  const many = L.length > 31;
  return (
    <div className="tb-ai-days">
      <p className="tb-ai-days-r" aria-live="polite">
        <b>{cur ? (cur.date === d.today ? `오늘 · ${md(cur.date)}` : md(cur.date)) : ''}</b>
        {cur ? (
          <span>
            {fmt(cur.n)}건 · {won(cur.usd)}
          </span>
        ) : null}
      </p>
      <div className={`tb-ai-days-b ${many ? 'is-many' : ''}`} onMouseLeave={() => setAt(null)}>
        {L.map((x, i) => (
          <button
            key={x.date}
            type="button"
            className={`${x.date === d.today ? 'is-today' : ''} ${at === i ? 'is-at' : ''}`}
            aria-label={`${md(x.date)} ${fmt(x.n)}건 ${won(x.usd)}`}
            onMouseEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(null)}
          >
            <i style={{ height: `${Math.max(x.usd > 0 ? 3 : 1, (x.usd / max) * 100)}%` }} />
          </button>
        ))}
      </div>
      <p className="tb-ai-days-x">
        <span>{L[0] ? mdShort(L[0].date) : ''}</span>
        <span>오늘</span>
      </p>
    </div>
  );
}

function Breakdown({ d, won }: { d: Usage; won: (usd: number) => string }) {
  const [dim, setDim] = useState<Dim>('user');
  const [tokOn, setTokOn] = useState(false);
  const rows =
    dim === 'user'
      ? d.byUser.map((r) => ({ ...r, label: r.name }))
      : dim === 'task'
        ? d.byTask.map((r) => ({ ...r, label: TASK[r.key] ?? r.key }))
        : d.byModel.map((r) => ({ ...r, label: r.key }));
  const sorted = [...rows].sort((a, b) => b.usd - a.usd);
  const top = Math.max(...sorted.map((r) => r.usd), 0.0001);
  const total = d.total.usd;
  return (
    <section className="tb-panel tb-ai-brk">
      <header className="tb-sec-h">
        <h2>어디에 썼나</h2>
        <p>최근 {d.days}일 · API 요금 많은 순</p>
        <div className="tb-sec-a">
          <button type="button" className="tb-btn tb-btn-text" aria-pressed={tokOn} onClick={() => setTokOn((v) => !v)}>
            {tokOn ? '토큰 숨기기' : '토큰까지 보기'}
          </button>
        </div>
      </header>
      <div className="tb-chips" role="group" aria-label="나눠 보기">
        {(
          [
            ['user', '사람별'],
            ['task', '일 종류별'],
            ['model', '모델별'],
          ] as [Dim, string][]
        ).map(([k, l]) => (
          <button key={k} type="button" className="tb-chip" aria-pressed={dim === k} onClick={() => setDim(k)}>
            {l}
          </button>
        ))}
      </div>
      {sorted.length ? (
        <div className={`tb-ai-brk-t ${tokOn ? 'is-tok' : ''}`} role="table" aria-label="쓴 곳">
          <div className="tb-ai-brk-h" role="row">
            <span role="columnheader">{dim === 'user' ? '사람' : dim === 'task' ? '일' : '모델'}</span>
            <span role="columnheader" className="tb-sr">
              비율 막대
            </span>
            <span role="columnheader" className="r">
              API 요금
            </span>
            <span role="columnheader" className="r">
              비율
            </span>
            <span role="columnheader" className="r">
              건수
            </span>
            {tokOn ? (
              <>
                <span role="columnheader" className="r">
                  입력
                </span>
                <span role="columnheader" className="r">
                  출력
                </span>
                <span role="columnheader" className="r">
                  캐시 읽기
                </span>
              </>
            ) : null}
          </div>
          {sorted.map((r) => (
            <div key={r.key} className="tb-ai-brk-r" role="row">
              <span role="cell" className="l">
                {r.label}
              </span>
              <span role="cell" className="b" aria-hidden="true">
                <i style={{ width: `${Math.max(1, (r.usd / top) * 100)}%` }} />
              </span>
              <span role="cell" className="r v">
                {won(r.usd)}
              </span>
              <span role="cell" className="r">
                {total > 0 ? `${Math.round((r.usd / total) * 100)}%` : '—'}
              </span>
              <span role="cell" className="r">
                {fmt(r.n)}건
              </span>
              {tokOn ? (
                <>
                  <span role="cell" className="r t">
                    {tok(r.input + r.cacheWrite)}
                  </span>
                  <span role="cell" className="r t">
                    {tok(r.output)}
                  </span>
                  <span role="cell" className="r t">
                    {tok(r.cache)}
                  </span>
                </>
              ) : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="tb-ai-none">이 기간에 쓴 기록이 없어요.</p>
      )}
    </section>
  );
}

/** 읽어주기 Google 목소리: 이번 달 종류별 글자 · 무료 범위 (95% 에서 다음 종류로) */
function TtsPanel({ t }: { t: NonNullable<Usage['tts']> }) {
  const now = t.tiers.find((x) => x.used + 1 <= x.free * 0.95);
  return (
    <section className="tb-panel tb-ai-tts">
      <header className="tb-sec-h">
        <h2>읽어주기 목소리</h2>
        <p>
          Google · {t.month} · {!t.on ? 'Google 키가 없어 Gemini 목소리로 읽어요' : now ? `지금 ${now.label} 사용 중` : '무료 범위를 다 써서 Gemini 목소리로 읽어요'}
        </p>
      </header>
      <ul className="tb-ai-tier">
        {t.tiers.map((x) => {
          const p = Math.min(100, (x.used / x.free) * 100);
          return (
            <li key={x.tier} className={now?.tier === x.tier ? 'is-now' : ''}>
              <span className="l">
                {x.label}
                {now?.tier === x.tier ? <span className="tb-lv is-ok">사용 중</span> : p >= 95 ? <span className="tb-lv">다 씀</span> : null}
              </span>
              <span className="b" aria-hidden="true">
                <i className={p >= 95 ? 'is-full' : ''} style={{ width: `${Math.max(p > 0 ? 1 : 0, p)}%` }} />
              </span>
              <span className="v">
                {fmt(x.used)} / {fmt(x.free)}자
              </span>
              <span className="p">{p.toFixed(p < 10 ? 1 : 0)}%</span>
            </li>
          );
        })}
      </ul>
      <p className="tb-ai-foot-n">매달 무료 범위 안에서 WaveNet → Neural2 → Chirp 3 HD → Standard 순서로 쓰고, 95%에 닿으면 다음으로 넘어가요. 매달 1일(미국 시간)에 다시 WaveNet부터.</p>
    </section>
  );
}

function UsageLoading() {
  return (
    <SkWrap label="사용량을 불러오는 중">
      <div className="tb-panel tb-ai-sk2">
        <div>
          <Sk w={120} h={14} />
          <Sk w={200} h={48} />
          <Sk w="80%" h={12} />
        </div>
        <div className="tb-ai-sk2-c">
          {Array.from({ length: 18 }, (_, i) => (
            <Sk key={i} w="100%" h={20 + ((i * 37) % 80)} />
          ))}
        </div>
      </div>
      <div className="tb-panel tb-ai-sk2-l">
        <Sk w={120} h={18} />
        <Sk h={12} />
        <Sk h={12} />
        <Sk h={12} />
      </div>
    </SkWrap>
  );
}

export function UsageN() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [d, setD] = useState<Usage | null>(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setErr('');
    api<Usage>(`ai/usage?days=${days}`)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [days, tick]);

  const head = (
    <div className="tb-ai-uhd">
      <p>구독이라 실제로 나가는 돈은 아니에요. 같은 일을 API로 했다면 낼 요금으로 바꿔 보여 줘요.</p>
      <div className="tb-chips" role="group" aria-label="기간">
        {(['7', '30', '90'] as const).map((k) => (
          <button key={k} type="button" className="tb-chip" aria-pressed={days === k} onClick={() => setDays(k)}>
            {k}일
          </button>
        ))}
      </div>
    </div>
  );

  if (err)
    return (
      <div className="tb-stack tb-ai-me">
        {head}
        <section className="tb-panel tb-ai-err" role="alert">
          <h2>사용량을 불러오지 못했어요</h2>
          <p>{err}</p>
          <button type="button" className="tb-btn" onClick={() => setTick((n) => n + 1)}>
            <Icon name="refresh" size={16} />
            다시 불러오기
          </button>
        </section>
      </div>
    );
  if (!d)
    return (
      <div className="tb-stack tb-ai-me">
        {head}
        <UsageLoading />
      </div>
    );

  const won = (usd: number) => `${fmt(usd * d.krw)}원`;
  const lim = d.limit;
  const est = d.total.estimated;

  return (
    <div className="tb-stack tb-ai-me">
      {head}
      <section className="tb-panel tb-hero tb-ai-uh">
        <div className="tb-hero-k">
          <p className="tb-hero-l">이번 달 API로 치면</p>
          <p className="tb-hero-v">
            {fmt(d.month.usd * d.krw)}
            <span className="tb-u">원</span>
          </p>
          <p className="tb-hero-d">
            이대로면 한 달 약 {won(d.month.projectedUsd)} · {fmt(d.month.n)}건
          </p>
          <dl className="tb-kv">
            <div>
              <dt>오늘</dt>
              <dd>
                <span>{won(d.today_.usd)}</span>
                {fmt(d.today_.n)}건
              </dd>
            </div>
            <div>
              <dt>최근 {d.days}일</dt>
              <dd>
                <span>{won(d.total.usd)}</span>
                {fmt(d.total.n)}건
              </dd>
            </div>
            {d.avgSec != null ? (
              <div>
                <dt>한 건 처리 시간</dt>
                <dd>평균 {d.avgSec}초</dd>
              </div>
            ) : null}
            <div>
              <dt>구독 한도</dt>
              <dd>
                <span>{lim.pausedNow ? `${hm(lim.until)}쯤 다시 받아요` : lim.last ? `마지막 ${hm(lim.last)}` : `최근 ${d.days}일 한 번도 안 걸림`}</span>
                <b className={`tb-lv ${lim.pausedNow ? 'is-risk' : lim.n ? 'is-warn' : 'is-ok'}`}>{lim.pausedNow ? '걸림 · 쉬는 중' : lim.n ? `${lim.n}회 걸림` : '여유'}</b>
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>날짜별 API 요금 환산</h2>
            <p>최근 {d.days}일 · 막대에 올리면 그날 값</p>
          </header>
          <DayBars d={d} won={won} />
          <p className="tb-ai-jobs">
            <span>
              맥미니 AI 처리 <b>{fmt(d.jobs.done)}</b>
            </span>
            <span>
              실패 <b className={d.jobs.failed ? 'tb-down' : ''}>{fmt(d.jobs.failed)}</b>
            </span>
            {d.jobs.queued ? (
              <span>
                지금 대기 <b>{fmt(d.jobs.queued)}</b>
              </span>
            ) : null}
            {d.lastLocal ? <span>마지막 처리 {hm(d.lastLocal)}</span> : null}
          </p>
        </div>
      </section>

      <Breakdown d={d} won={won} />
      {d.tts ? <TtsPanel t={d.tts} /> : null}

      <details className="tb-panel tb-ai-how">
        <summary>
          요금 · 사용량 계산 방법
          <Icon name="chevD" size={16} />
        </summary>
        <ul>
          <li>
            요금은 맥미니 Claude Code가 일마다 계산한 API 요금이에요(Anthropic 공식 단가, 캐시 포함). 환율 1달러 = {fmt(d.krw)}원.
            {est ? ` 요금 정보가 없던 ${fmt(est)}건(예전 기록)은 모델 단가로 추정했어요.` : ''}
          </li>
          <li>맥미니 Claude Code는 자기 안내문 · 도구 설명이 붙어 토큰을 더 써요. 서버가 API를 직접 부르면 이보다 적게 나올 수 있어요.</li>
          <li>사람별: 그 사람이 직접 시킨 일(대화 · 상담 · 업무 지시 · 답글 초안 · 다시 분석 · 요약 · 게시물 문구). 매일 아침 리뷰 분석 같은 자동 일은 &apos;자동 · 루틴&apos;이에요.</li>
          <li>구독 한도에 걸리면 맥미니 AI가 10분 쉬었다가 다시 받아요. 자주 걸리면 구독 등급을 올리거나 API로 바꾸는 걸 생각해 보세요.</li>
        </ul>
      </details>
    </div>
  );
}
