'use client';

import { useEffect, useState } from 'react';
import { api } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import { UsageN } from './v2/usage-n';
import { fmt, KpiBox, Seg } from '../mkt/common';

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

const tok = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : String(n);
const hm = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Seoul' })
    : '';

/**
 * AI 비서 > 사용량. 맥미니 구독 AI 를 얼마나 쓰는지, 같은 일을 API 로 했다면 얼마인지.
 * 요금은 맥미니 Claude Code 가 일마다 계산해 준 값(없으면 공식 단가로 추정), 원화는 서버 AI_USD_KRW 환율.
 */
export function UsageTab() {
  const skin = useSkin();
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);
  if (!on) return null;
  return skin === 'n' ? <UsageN /> : <UsageTabLegacy />;
}

/** 지금 화면 (옛 모양) */
function UsageTabLegacy() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [d, setD] = useState<Usage | null>(null);
  const [err, setErr] = useState('');
  // 휴대폰: 토큰 칸 셋을 하나로 합쳐 표가 화면에 들어오게
  const [mob, setMob] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 700px)');
    const on = () => setMob(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);

  useEffect(() => {
    setErr('');
    api<Usage>(`ai/usage?days=${days}`)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [days]);

  if (err) return <div className="card mut">사용량을 불러오지 못했어요: {err}</div>;
  if (!d) return <div className="card mut">불러오는 중…</div>;

  const won = (usd: number) => `${fmt(Math.round(usd * d.krw))}원`;
  const max = Math.max(...d.byDay.map((x) => x.usd), 0.0001);
  const est = d.total.estimated;

  return (
    <div className="col" style={{ gap: 14 }}>
      <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="sm mut" style={{ flex: '1 1 220px' }}>구독이라 실제로 나가는 돈은 아니에요. 같은 일을 API로 했다면 낼 요금으로 바꿔 보여 줘요.</div>
        <Seg
          items={[
            ['7', '7일'],
            ['30', '30일'],
            ['90', '90일'],
          ]}
          cur={days}
          onPick={setDays}
        />
      </div>

      <div className="grid g4">
        <KpiBox
          l="이번 달 API로 치면"
          v={won(d.month.usd)}
          s={`이대로면 한 달 약 ${won(d.month.projectedUsd)} · ${fmt(d.month.n)}건`}
        />
        <KpiBox l="오늘" v={`${fmt(d.today_.n)}건`} s={won(d.today_.usd)} />
        <KpiBox
          l={`최근 ${d.days}일`}
          v={`${fmt(d.total.n)}건`}
          s={`${won(d.total.usd)}${d.avgSec != null ? ` · 한 건 평균 ${d.avgSec}초` : ''}`}
        />
        <KpiBox
          l="구독 한도"
          v={d.limit.pausedNow ? '걸림 · 쉬는 중' : d.limit.n ? `${d.limit.n}회 걸림` : '여유'}
          cls={d.limit.pausedNow ? 'red' : d.limit.n ? 'yel' : 'grn'}
          s={
            d.limit.pausedNow
              ? `${hm(d.limit.until)}쯤 다시 받아요`
              : d.limit.last
                ? `마지막 ${hm(d.limit.last)}`
                : `최근 ${d.days}일 한 번도 안 걸림`
          }
        />
      </div>

      <div className="card">
        <div className="card-h">
          <div className="card-t">
            <h3>날짜별 API 요금 환산</h3>
            <p>
              맥미니 AI 처리 {fmt(d.jobs.done)} · 실패 {fmt(d.jobs.failed)}
              {d.jobs.queued ? ` · 지금 대기 ${d.jobs.queued}` : ''}
              {d.lastLocal ? ` · 마지막 처리 ${hm(d.lastLocal)}` : ''}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: d.byDay.length > 30 ? 0 : 2, height: 120 }}>
          {d.byDay.map((x) => (
            <div
              key={x.date}
              title={`${x.date} · ${x.n}건 · ${won(x.usd)}`}
              style={{
                flex: 1,
                minWidth: 0,
                height: `${Math.max(x.usd > 0 ? 3 : 1, (x.usd / max) * 100)}%`,
                background: x.usd > 0 ? 'var(--acc2)' : 'var(--line, #ddd)',
                borderRadius: 2,
              }}
            />
          ))}
        </div>
        <div className="row xs mut" style={{ marginTop: 4 }}>
          <span className="grow">{d.byDay[0]?.date.slice(5).replace('-', '/')}</span>
          <span>{d.byDay.at(-1)?.date.slice(5).replace('-', '/')}</span>
        </div>
      </div>

      {d.tts && <TtsCard t={d.tts} />}

      <UsageTable title="사람별" rows={d.byUser} label={(k) => d.byUser.find((x) => x.key === k)?.name ?? k} won={won} total={d.total.usd} mob={mob} />
      <UsageTable title="일 종류별" rows={d.byTask} label={(k) => TASK[k] ?? k} won={won} total={d.total.usd} mob={mob} />
      <UsageTable title="모델별" rows={d.byModel} label={(k) => k} won={won} total={d.total.usd} mob={mob} />

      <details className="card ai-notes">
        <summary>요금 · 사용량 계산 방법</summary>
        <div className="sm mut" style={{ lineHeight: 1.7, marginTop: 8 }}>
        · 요금은 맥미니 Claude Code가 일마다 계산한 API 요금이에요(Anthropic 공식 단가, 캐시 포함). 환율 1달러 = {fmt(d.krw)}원.
        {est ? ` 요금 정보가 없던 ${fmt(est)}건(예전 기록)은 모델 단가로 추정했어요.` : ''}
        <br />· 맥미니 Claude Code는 자기 안내문 · 도구 설명이 붙어 토큰을 더 써요. 서버가 API를 직접 부르면 이보다 적게 나올 수 있어요.
        <br />· 사람별: 그 사람이 직접 시킨 일(대화 · 상담 · 업무 지시 · 답글 초안 · 다시 분석 · 요약 · 게시물 문구). 매일 아침 리뷰 분석 같은 자동 일은 '자동 · 루틴'이에요.
        <br />· 구독 한도에 걸리면 맥미니 AI가 10분 쉬었다가 다시 받아요. 자주 걸리면 구독 등급을 올리거나 API로 바꾸는 걸 생각해 보세요.
        </div>
      </details>
    </div>
  );
}

function UsageTable({
  title,
  rows,
  label,
  won,
  total,
  mob,
}: {
  title: string;
  rows: (Sum & { key: string })[];
  label: (k: string) => string;
  won: (usd: number) => string;
  total: number;
  mob: boolean;
}) {
  return (
    <div className="card">
      <div className="card-h">
        <div className="card-t">
          <h3>{title}</h3>
        </div>
      </div>
      <div className="tw">
        <table className="ai-tbl">
          <tbody>
            <tr>
              <th>이름</th>
              <th className="n">건수</th>
              {mob ? (
                <th className="n">토큰</th>
              ) : (
                <>
                  <th className="n">입력</th>
                  <th className="n">출력</th>
                  <th className="n">캐시 읽기</th>
                </>
              )}
              <th className="n">API 요금</th>
              <th className="n">비율</th>
            </tr>
            {rows.length ? (
              rows.map((r) => (
                <tr key={r.key}>
                  <td className="sm">{label(r.key)}</td>
                  <td className="n">{fmt(r.n)}</td>
                  {mob ? (
                    <td className="n">{tok(r.input + r.cacheWrite + r.output + r.cache)}</td>
                  ) : (
                    <>
                      <td className="n">{tok(r.input + r.cacheWrite)}</td>
                      <td className="n">{tok(r.output)}</td>
                      <td className="n">{tok(r.cache)}</td>
                    </>
                  )}
                  <td className="n">{won(r.usd)}</td>
                  <td className="n">{total > 0 ? `${Math.round((r.usd / total) * 100)}%` : '—'}</td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={mob ? 5 : 7} className="mut sm">
                  이 기간에 쓴 기록이 없어요.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** 읽어주기 Google 목소리: 이번 달 종류별 글자 · 무료 범위 (95% 에서 다음 종류로) */
function TtsCard({ t }: { t: NonNullable<Usage['tts']> }) {
  const now = t.tiers.find((x) => x.used + 1 <= x.free * 0.95);
  return (
    <div className="card">
      <div className="card-h">
        <div className="card-t">
          <h3>읽어주기 목소리 · Google {t.month}</h3>
          <p>
            {!t.on ? 'Google 키가 없어 Gemini 목소리로 읽어요' : now ? `지금 ${now.label} 사용 중` : '무료 범위를 다 써서 Gemini 목소리로 읽어요'}
          </p>
        </div>
      </div>
      <div className="col" style={{ gap: 10, marginTop: 10 }}>
        {t.tiers.map((x) => {
          const p = Math.min(100, (x.used / x.free) * 100);
          return (
            <div key={x.tier}>
              <div className="row sm" style={{ marginBottom: 4 }}>
                <span className="grow">
                  {x.label}
                  {now?.tier === x.tier ? <span className="tag grn" style={{ marginLeft: 6 }}>사용 중</span> : null}
                </span>
                <span className="mut">
                  {fmt(x.used)} / {fmt(x.free)}자 · {p.toFixed(p < 10 ? 1 : 0)}%
                </span>
              </div>
              <div style={{ height: 6, borderRadius: 3, background: 'var(--line)' }}>
                <div style={{ width: `${p}%`, height: '100%', borderRadius: 3, background: p >= 95 ? 'var(--red)' : 'var(--acc2)' }} />
              </div>
            </div>
          );
        })}
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        매달 무료 범위 안에서 WaveNet → Neural2 → Chirp 3 HD → Standard 순서로 쓰고, 95%에 닿으면 다음으로 넘어가요. 매달 1일(미국 시간)에 다시 WaveNet부터.
      </div>
    </div>
  );
}
