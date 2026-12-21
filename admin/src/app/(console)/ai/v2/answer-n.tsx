'use client';

import { Fragment, useState, type ReactNode } from 'react';
import { Icon } from '@the-besir/ui';

/* =====================================================================
 * 깍두기 대답 글을 읽기 좋게 그린다 (AI 비서 2차).
 *  - 빈 줄 = 문단, '- · • 1.' 로 시작하는 줄 = 목록, ':' 로 끝나는 짧은 줄 = 소제목 (옛 화면과 같은 규칙)
 *  - '| 가 | 나 |' 줄 = 표, 따옴표로 감싼 문단 = 초안 상자
 *  - 같은 단위 값이 줄마다 하나씩 있는 목록(매장 645만 원 …)은 "값 목록"으로 본다
 *  - 보이는 방식은 선택지 ai_ans: a 막대 줄 · b 요약 숫자 먼저 · c 글 그대로
 * ===================================================================== */

export type AnsMode = 'a' | 'b' | 'c';
type UnitKind = 'won' | 'cnt' | 'pct' | 'score';

interface Measure {
  label: string;
  value: string;
  num: number;
  unit: UnitKind;
  extra: string;
}
interface Item {
  mark: string | null;
  text: string;
  m: Measure | null;
}
type Blk =
  | { k: 'h'; text: string; n: number }
  | { k: 'p'; lines: string[]; n: number }
  | { k: 'list'; ordered: boolean; items: Item[]; bars: UnitKind | null; n: number }
  | { k: 'quote'; text: string; n: number }
  | { k: 'table'; head: string[]; rows: string[][]; n: number };

/* ---------- 숫자 읽기 ---------- */
const NUM = String.raw`\d{1,3}(?:,\d{3})+|\d+`;
// 1억 2,600만 원 · 5,630만 원 · 1.2억 원 · 32,413원 · 27개 · 45% · 4.8점
const VALUE = String.raw`(?:(?:${NUM})(?:\.\d+)?\s*억(?:\s*(?:${NUM})\s*만)?\s*원?|(?:${NUM})(?:\.\d+)?\s*만\s*원?|(?:${NUM})\s*원|(?:${NUM})(?:\.\d+)?\s*(?:개|건|곳|명|통|회)|(?:${NUM})(?:\.\d+)?\s*%p?|\d(?:\.\d)?\s*점)`;
const RE_MEASURE = new RegExp(String.raw`^(.{1,20}?)[\s:：]+(${VALUE})(.*)$`);
// 글 안에서 강조할 숫자: 부호 있는 % (오르내림) · 값 · 화살표
const RE_INLINE = new RegExp(String.raw`([+\-−]\d+(?:\.\d+)?\s*%p?)|(${VALUE})|(→)`, 'g');

function unitOf(v: string): UnitKind {
  if (/%/.test(v)) return 'pct';
  if (/점$/.test(v)) return 'score';
  if (/원$|만\s*$|억/.test(v)) return 'won';
  return 'cnt';
}
const toNum = (s: string) => Number(s.replace(/,/g, '')) || 0;
function numOf(v: string): number {
  const s = v.replace(/\s/g, '');
  const eok = s.match(/^([\d,.]+)억(?:([\d,]+)만)?/);
  if (eok) return toNum(eok[1]) * 1e8 + (eok[2] ? toNum(eok[2]) * 1e4 : 0);
  const man = s.match(/^([\d,.]+)만/);
  if (man) return toNum(man[1]) * 1e4;
  const m = s.match(/^[\d,.]+/);
  return m ? toNum(m[0]) : 0;
}

function measureOf(text: string): Measure | null {
  const t = text.replace(/\*\*/g, '').trim();
  const m = t.match(RE_MEASURE);
  if (!m) return null;
  const label = m[1].replace(/[\s:：]+$/, '').trim();
  const value = m[2].trim();
  const unit = unitOf(value);
  // 뒤에 같은 단위 값이 또 있으면 (1위 … 512만 원, 2위 … 447만 원) 한 줄에 값이 둘이라 값 목록이 아니다
  const rest = m[3];
  const again = rest.match(new RegExp(VALUE, 'g')) ?? [];
  if (again.some((x) => unitOf(x) === unit)) return null;
  if (!label || /[.!?。]$/.test(label)) return null;
  const extra = rest
    .trim()
    .replace(/^[·,]\s*/, '')
    .replace(/^\((.*)\)$/, '$1')
    .trim();
  return { label, value: value.replace(/(\d)\s*(만|억)\s*원/, '$1$2 원'), num: numOf(value), unit, extra };
}

/* ---------- 글 → 덩어리 ---------- */
const RE_LI = /^\s*(?:([-•·*])|(\d+)[.)])\s+(.*)$/;
const RE_H = /^[^\s].{0,24}[:：]$/;
const isRow = (l: string) => /^\s*\|.*\|\s*$/.test(l);
const isQuote = (s: string) => /^\s*["“][\s\S]{8,}["”]\s*$/.test(s);

export function parseAnswer(text: string): Blk[] {
  const L = text.replace(/\r/g, '').split('\n');
  const out: Blk[] = [];
  let para: string[] = [];
  const endPara = () => {
    if (!para.length) return;
    const t = para.join('\n');
    if (isQuote(t)) out.push({ k: 'quote', text: t.trim().replace(/^["“]|["”]$/g, ''), n: Math.max(1, Math.ceil(t.length / 44)) });
    else out.push({ k: 'p', lines: para, n: para.length });
    para = [];
  };
  for (let i = 0; i < L.length; i++) {
    const ln = L[i];
    if (!ln.trim()) {
      endPara();
      continue;
    }
    if (isRow(ln)) {
      endPara();
      const rows: string[][] = [];
      while (i < L.length && isRow(L[i])) {
        const cells = L[i].trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      i--;
      if (rows.length) out.push({ k: 'table', head: rows[0], rows: rows.slice(1), n: rows.length });
      continue;
    }
    const li = ln.match(RE_LI);
    if (li) {
      endPara();
      const items: Item[] = [];
      const ordered = !!li[2];
      while (i < L.length) {
        const m = L[i].match(RE_LI);
        if (!m || !!m[2] !== ordered) break;
        items.push({ mark: m[2] ? m[2] : null, text: m[3], m: measureOf(m[3]) });
        i++;
      }
      i--;
      const ms = items.map((x) => x.m);
      const u = ms[0]?.unit;
      const bars = items.length >= 2 && u && u !== 'score' && ms.every((x) => x && x.unit === u && x.num >= 0) ? u : null;
      out.push({ k: 'list', ordered, items, bars, n: items.length });
      continue;
    }
    const plain = ln.replace(/\*\*/g, '');
    if (RE_H.test(plain)) {
      endPara();
      out.push({ k: 'h', text: plain.replace(/[:：]$/, ''), n: 1 });
      continue;
    }
    para.push(ln);
  }
  endPara();
  return out;
}

/** 앞 몇 줄만 보이고 나머지는 '자세히 보기'로. 소제목은 바로 뒤 덩어리와 같이 다닌다 */
const SHOW = 6;
function splitShow(B: Blk[]): [Blk[], Blk[]] {
  const total = B.reduce((a, b) => a + b.n, 0);
  if (total <= SHOW + 2) return [B, []];
  let n = 0;
  let i = 0;
  while (i < B.length && n < SHOW) {
    const step = B[i].k === 'h' && i + 1 < B.length ? 2 : 1;
    for (let j = 0; j < step; j++) n += B[i + j].n;
    i += step;
  }
  const rest = B.slice(i);
  if (rest.reduce((a, b) => a + b.n, 0) < 3) return [B, []];
  return [B.slice(0, i), rest];
}

/* ---------- 글 안의 숫자 ---------- */
function Inl({ s, mode }: { s: string; mode: AnsMode }) {
  const parts = s.split(/(\*\*[^*]+\*\*)/g).filter(Boolean);
  return (
    <>
      {parts.map((p, i) => {
        const strong = /^\*\*.*\*\*$/.test(p);
        const body = strong ? p.slice(2, -2) : p;
        const nodes: ReactNode[] = [];
        let last = 0;
        for (const m of body.matchAll(RE_INLINE)) {
          const at = m.index ?? 0;
          if (at > last) nodes.push(body.slice(last, at));
          if (m[1]) {
            const neg = /^[-−]/.test(m[1]);
            const v = m[1].replace(/^[+\-−]/, '');
            nodes.push(
              mode === 'c' ? (
                <b key={at} className="tb-ai-n">{m[1]}</b>
              ) : (
                <span key={at} className={`tb-ai-dl ${neg ? 'tb-down' : 'tb-up'}`}>
                  <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
                    <path d={neg ? 'M4 7L.5 1h7z' : 'M4 1l3.5 6h-7z'} />
                  </svg>
                  <span className="tb-sr">{neg ? '내림' : '오름'}</span>
                  {v}
                </span>
              ),
            );
          } else if (m[2]) nodes.push(<b key={at} className="tb-ai-n">{m[2]}</b>);
          else if (m[3]) nodes.push(<span key={at} className="tb-ai-arr">→</span>);
          last = at + m[0].length;
        }
        if (last < body.length) nodes.push(body.slice(last));
        return strong ? (
          <strong key={i} className="tb-ai-strong">
            {nodes}
          </strong>
        ) : (
          <Fragment key={i}>{nodes}</Fragment>
        );
      })}
    </>
  );
}

/* ---------- 값 목록 ----------
 * 값 목록이 있는 대답은 대답 전체가 한 격자다 (ai-n.css .has-vals). 목록마다 칸 너비를 따로 재지 않고
 * 같은 대답의 목록끼리 이름 · 막대 · 값 칸을 나눠 써서, "상위 3곳"과 "하위 2곳" 막대가 같은 자리에서 시작하고 같은 눈금으로 끝난다.
 * geo.ord: 번호 있는 목록이 하나라도 있으면 모든 목록에 번호 칸(비어 있어도)을 둔다. geo.x: 덧붙임 칸 */
interface Geo {
  ord: boolean;
  x: boolean;
}
const scaleKey = (u: UnitKind) => u;
function ValueList({ b, mode, max, geo }: { b: Extract<Blk, { k: 'list' }>; mode: AnsMode; max: Record<string, number>; geo: Geo }) {
  const u = b.bars!;
  const top = max[scaleKey(u)] || 1;
  return (
    <ol className={mode === 'a' ? 'tb-ai-bars' : 'tb-ai-vl'}>
      {b.items.map((x, i) => {
        const m = x.m!;
        return (
          <li key={i}>
            {geo.ord ? <span className="i">{b.ordered ? x.mark : ''}</span> : null}
            <span className="l" title={m.label}>
              {m.label}
            </span>
            {mode === 'a' ? (
              <span className="b" aria-hidden="true">
                <i style={{ width: `${Math.max(2, (m.num / top) * 100)}%` }} />
              </span>
            ) : null}
            <span className="v">{m.value}</span>
            {geo.x ? <span className="x">{m.extra ? <Inl s={m.extra} mode={mode} /> : null}</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

const isNumCell = (c: string) => /^[+\-−]?[\d,.]+\s*(?:%p?|원|만\s*원|억\s*원|만|억|개|건|곳|명|점|회|일)?$/.test(c.trim());

function Block({ b, mode, max, geo }: { b: Blk; mode: AnsMode; max: Record<string, number>; geo: Geo }) {
  if (b.k === 'h') return <p className="tb-ai-h">{b.text}</p>;
  if (b.k === 'quote')
    return (
      <blockquote className="tb-ai-quote">
        <span className="tb-ai-quote-l">초안</span>
        {b.text}
      </blockquote>
    );
  if (b.k === 'table') {
    const num = b.head.map((_, c) => b.rows.length > 0 && b.rows.every((r) => !r[c] || isNumCell(r[c])));
    // 선택지 a: 부호 없는 돈 · 개수 열 중 첫 열 앞에 막대 칸을 하나 둔다 (3줄 이상일 때). 표도 한눈에 크고 작음이 보이게
    const bc =
      mode === 'a' && b.rows.length >= 3
        ? b.head.findIndex((_, c) => num[c] && b.rows.every((r) => !r[c] || (!/^[+\-−]/.test(r[c].trim()) && /원|개|건|명|곳|회/.test(r[c]))))
        : -1;
    const top = bc >= 0 ? Math.max(...b.rows.map((r) => numOf(r[bc] ?? '')), 0) || 1 : 1;
    return (
      <div className="tb-ai-tw">
        <table className="tb-ai-tbl">
          <thead>
            <tr>
              {b.head.map((h, c) => (
                <Fragment key={c}>
                  {c === bc ? (
                    <th className="tb-ai-tb">
                      <span className="tb-sr">크기</span>
                    </th>
                  ) : null}
                  <th className={num[c] ? 'r' : ''}>{h}</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i}>
                {b.head.map((_, c) => (
                  <Fragment key={c}>
                    {c === bc ? (
                      <td className="tb-ai-tb" aria-hidden="true">
                        <span>
                          <i style={{ width: `${Math.max(2, (numOf(r[c] ?? '') / top) * 100)}%` }} />
                        </span>
                      </td>
                    ) : null}
                    <td className={num[c] ? 'r' : ''}>
                      <Inl s={r[c] ?? ''} mode={mode} />
                    </td>
                  </Fragment>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (b.k === 'list') {
    if (b.bars && mode !== 'c') return <ValueList b={b} mode={mode} max={max} geo={geo} />;
    return (
      <ul className={`tb-ai-li ${b.ordered ? 'is-ord' : ''}`}>
        {b.items.map((x, i) => (
          <li key={i}>
            <span className="m">{x.mark ? `${x.mark}.` : ''}</span>
            <span>
              <Inl s={x.text} mode={mode} />
            </span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <p className="tb-ai-p">
      {b.lines.map((l, i) => (
        <Fragment key={i}>
          {i ? <br /> : null}
          <Inl s={l} mode={mode} />
        </Fragment>
      ))}
    </p>
  );
}

/* ---------- 요약 숫자 (선택지 b) ---------- */
const PARTICLE = /(은|는|이|가|을|를|도|의|로|으로|에서|에)$/;
const FILLER = /^(모두|총|전체|약|합계|아직|모두해서)$/;
function labelBefore(s: string): string {
  const seg = s.split(/[.!?。]\s+|:\s+/).pop() ?? s;
  const words = seg.replace(/^\s*(?:[-•·*]|\d+[.)])\s+/, '').trim().split(/\s+/).filter(Boolean);
  while (words.length && FILLER.test(words[words.length - 1])) words.pop();
  const w = words.slice(-4);
  if (!w.length) return '';
  w[w.length - 1] = w[w.length - 1].replace(PARTICLE, '');
  let out = w.join(' ').replace(/[,·]$/, '').trim();
  // 짝이 안 맞는 괄호는 뗀다 ("(지난주 같은 요일 대비" → "지난주 같은 요일 대비")
  if (out.includes('(') && !out.includes(')')) out = out.replace('(', '');
  if (out.includes(')') && !out.includes('(')) out = out.replace(')', '');
  return out.trim();
}
export function heroOf(text: string): { label: string; value: string; delta: { neg: boolean; v: string; note: string } | null } | null {
  const plain = text.replace(/\r/g, '');
  const lines = plain.split('\n').filter((l) => l.trim());
  const re = new RegExp(VALUE, 'g');
  let pick: { line: string; at: number; value: string } | null = null;
  // 굵게 쓴 값 → 돈 → 개수 순서로
  const bold = plain.match(new RegExp(String.raw`\*\*(${VALUE})\*\*`));
  if (bold) {
    const line = lines.find((l) => l.includes(bold[0])) ?? '';
    pick = { line: line.replace(/\*\*/g, ''), at: line.replace(/\*\*/g, '').indexOf(bold[1]), value: bold[1] };
  }
  for (const want of ['won', 'cnt'] as const) {
    if (pick) break;
    for (const l0 of lines) {
      const l = l0.replace(/\*\*/g, '');
      if (RE_H.test(l)) continue;
      const m = [...l.matchAll(re)].find((x) => unitOf(x[0]) === want);
      if (m) {
        pick = { line: l, at: m.index ?? 0, value: m[0] };
        break;
      }
    }
  }
  if (!pick) return null;
  const label = labelBefore(pick.line.slice(0, pick.at));
  if (!label) return null;
  // 같은 줄(또는 다음 문장)의 오르내림
  const after = pick.line.slice(pick.at + pick.value.length);
  let delta: { neg: boolean; v: string; note: string } | null = null;
  const signed = after.match(/([+\-−])(\d+(?:\.\d+)?)\s*%/);
  const worded = after.match(/(\d+(?:\.\d+)?)\s*%\s*(늘었|줄었|증가|감소)/);
  if (signed) delta = { neg: signed[1] !== '+', v: `${signed[2]}%`, note: labelBefore(after.slice(0, after.indexOf(signed[0]))) };
  else if (worded) delta = { neg: /줄었|감소/.test(worded[2]), v: `${worded[1]}%`, note: labelBefore(after.slice(0, after.indexOf(worded[0]))) };
  return { label, value: pick.value.replace(/(\d)\s*(만|억)\s*원/, '$1$2 원'), delta };
}

function Hero({ text }: { text: string }) {
  const h = heroOf(text);
  if (!h) return null;
  return (
    <div className="tb-ai-hero">
      <p className="l">{h.label}</p>
      <p className="v">
        {h.value}
        {h.delta ? (
          <span className={`tb-ai-dl is-chip ${h.delta.neg ? 'tb-down' : 'tb-up'}`}>
            <svg viewBox="0 0 8 8" width="8" height="8" aria-hidden="true">
              <path d={h.delta.neg ? 'M4 7L.5 1h7z' : 'M4 1l3.5 6h-7z'} />
            </svg>
            <span className="tb-sr">{h.delta.neg ? '내림' : '오름'}</span>
            {h.delta.v}
          </span>
        ) : null}
        {h.delta?.note ? <span className="n">{h.delta.note}</span> : null}
      </p>
    </div>
  );
}

/** 대답 본문. full 이면 접지 않는다 */
export function AnswerBody({ text, mode, full = false }: { text: string; mode: AnsMode; full?: boolean }) {
  const [open, setOpen] = useState(false);
  const B = parseAnswer(text);
  // 같은 대답 안의 값 목록끼리는 같은 눈금 (상위 3곳 · 하위 2곳 막대가 서로 비교되게)
  const max: Record<string, number> = {};
  for (const b of B)
    if (b.k === 'list' && b.bars) for (const x of b.items) max[b.bars] = Math.max(max[b.bars] ?? 0, x.m?.num ?? 0);
  const vals = mode === 'c' ? [] : B.filter((b): b is Extract<Blk, { k: 'list' }> => b.k === 'list' && !!b.bars);
  const geo: Geo = { ord: vals.some((b) => b.ordered), x: vals.some((b) => b.items.some((x) => x.m?.extra)) };
  const [show, rest] = full ? [B, []] : splitShow(B);
  const restHeads = rest.filter((b): b is Extract<Blk, { k: 'h' }> => b.k === 'h').map((b) => b.text);
  return (
    <div className={`tb-ai-ans is-${mode}${vals.length ? ' has-vals' : ''}`}>
      {mode === 'b' ? <Hero text={text} /> : null}
      {show.map((b, i) => (
        <Block key={i} b={b} mode={mode} max={max} geo={geo} />
      ))}
      {rest.length ? (
        <>
          {open ? rest.map((b, i) => <Block key={`r${i}`} b={b} mode={mode} max={max} geo={geo} />) : null}
          <button type="button" className="tb-btn tb-btn-text tb-ai-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? '접기' : `자세히 보기${restHeads.length ? ` · ${restHeads.slice(0, 3).join(' · ')}` : ''}`}
            <Icon name="chevD" size={16} />
          </button>
        </>
      ) : null}
    </div>
  );
}
