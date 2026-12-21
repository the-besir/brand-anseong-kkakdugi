'use client';

import { memo, type ReactNode } from 'react';
import type { Signer } from '../doc';

/* =====================================================================
 * 계약서 2차 — 문서 종이. 옛 화면은 문서를 새 창(previewDoc)에서만 볼 수 있었다.
 * 2차는 팝업 안에서 바로 읽는다: 본사가 채운 값 · 서명자가 채운 값 · 서명 그림을 제자리에 넣는다.
 * 본문 문법은 옛 것과 같다 (doc.ts 맨 위 설명)
 *   {{필드}}       본사가 채우는 값
 *   {{역할:필드}}  그 서명자가 서명할 때 채우는 칸
 *   [[서명:역할]]  그 서명자의 서명란
 *   【제목】 / 제N조  장 제목 · 조항
 * HTML 문자열을 만들지 않고 React 요소로 그린다 (값이 그대로 글자로만 들어간다)
 * ===================================================================== */

export type Tok =
  | { t: 'x'; v: string }
  | { t: 'f'; k: string }
  | { t: 'r'; role: string; k: string }
  | { t: 's'; role: string; i: number };
export interface Line {
  kind: 'h' | 'a' | 'p' | 'gap';
  id: string;
  /** 장 제목 · 조항 이름 (제1조 (목적)) */
  label?: string;
  toks: Tok[];
}
export interface TocItem {
  id: string;
  label: string;
  arts: { id: string; label: string }[];
}

const RE = /\{\{\s*([^}:]+?)\s*(?::\s*([^}]+?)\s*)?\}\}|\[\[\s*서명\s*:\s*([^\]]+?)\s*\]\]/g;

const cache = new Map<string, Line[]>();
/** 본문 → 줄 목록 (같은 본문은 한 번만 나눈다) */
export function parseDoc(body: string): Line[] {
  const hit = cache.get(body);
  if (hit) return hit;
  const spots: Record<string, number> = {};
  const toksOf = (s: string): Tok[] => {
    const out: Tok[] = [];
    let at = 0;
    for (const m of s.matchAll(RE)) {
      if (m.index! > at) out.push({ t: 'x', v: s.slice(at, m.index) });
      if (m[3]) {
        const role = m[3];
        spots[role] = (spots[role] ?? 0) + 1;
        out.push({ t: 's', role, i: spots[role] });
      } else if (m[2]) out.push({ t: 'r', role: m[1], k: m[2] });
      else out.push({ t: 'f', k: m[1] });
      at = m.index! + m[0].length;
    }
    if (at < s.length) out.push({ t: 'x', v: s.slice(at) });
    return out;
  };
  const lines = String(body || '')
    .split('\n')
    .map((raw, n): Line => {
      const id = `doc-${n}`;
      if (/^【.*】/.test(raw)) return { kind: 'h', id, label: raw.replace(/^【\s*|\s*】.*$/g, ''), toks: toksOf(raw.replace(/^【|】/g, '')) };
      const a = raw.match(/^(제\s?\d+조\s?(\([^)]*\))?)([\s\S]*)$/);
      if (a) return { kind: 'a', id, label: a[1].trim(), toks: toksOf(a[3]) };
      if (!raw.trim()) return { kind: 'gap', id, toks: [] };
      return { kind: 'p', id, toks: toksOf(raw) };
    });
  if (cache.size > 12) cache.clear();
  cache.set(body, lines);
  return lines;
}

/** 목차: 장(【】) 아래 조항. 장이 없는 짧은 문서는 조항만 */
export function tocOf(lines: Line[]): TocItem[] {
  const out: TocItem[] = [];
  for (const l of lines) {
    if (l.kind === 'h') out.push({ id: l.id, label: l.label ?? '', arts: [] });
    else if (l.kind === 'a') {
      const art = { id: l.id, label: l.label ?? '' };
      if (out.length) out[out.length - 1].arts.push(art);
      else out.push({ id: l.id, label: art.label, arts: [] });
    }
  }
  return out;
}

/** 서명란 수: 역할마다 */
export function spotsOf(lines: Line[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const l of lines) for (const t of l.toks) if (t.t === 's') out[t.role] = Math.max(out[t.role] ?? 0, t.i);
  return out;
}

/** 서명란 위치 id (뛰어가기용) */
export const spotId = (role: string, i: number) => `doc-s-${role}-${i}`;
/** 값 칸 위치 id: 그 필드가 처음 나오는 곳 */
export const fieldId = (k: string) => `doc-f-${k.replace(/[^가-힣a-zA-Z0-9]/g, '_')}`;

/** 글자 수로 칸 너비 어림 (한글 1em · 그 밖 0.6em) */
const widthOf = (s: string) => {
  let w = 0;
  for (const ch of s) w += /[가-힣ㄱ-ㅎ]/.test(ch) ? 1 : 0.6;
  return `${Math.min(28, Math.max(5, w + 1.5))}em`;
};

export interface PaperProps {
  lines: Line[];
  fields: Record<string, string>;
  signers?: Signer[];
  /** read: 읽기 · edit: 값을 누르면 왼쪽 칸으로 · inline: 문서 안 칸에 바로 쓰기 */
  mode: 'read' | 'edit' | 'inline';
  /** 지금 고친 필드 (그 값이 들어간 곳을 모두 표시) */
  active?: string;
  onField?: (k: string) => void;
  onInput?: (k: string, v: string) => void;
  /** 본사 서명란을 '본사가 서명할 곳'으로 표시 */
  hqTurn?: boolean;
  className?: string;
}

/** 문서 종이 한 장 */
export const Paper = memo(function Paper({ lines, fields, signers = [], mode, active, onField, onInput, hqTurn, className }: PaperProps) {
  const firstField = new Set<string>();
  const who = (role: string) => signers.find((s) => s.role === role);
  const roleName = (role: string) => (role === '갑' ? '본사' : role);
  const tok = (t: Tok, key: number): ReactNode => {
    if (t.t === 'x') return t.v;
    if (t.t === 'f') {
      const v = fields[t.k]?.trim() ?? '';
      const first = !firstField.has(t.k);
      firstField.add(t.k);
      const id = first ? fieldId(t.k) : undefined;
      const on = active === t.k ? ' is-on' : '';
      if (mode === 'inline')
        return (
          <input
            key={key}
            id={id}
            data-k={t.k}
            className={`fi${v ? '' : ' is-empty'}${on}`}
            value={fields[t.k] ?? ''}
            placeholder={t.k}
            aria-label={t.k}
            style={{ width: widthOf(v || t.k) }}
            onFocus={() => onField?.(t.k)}
            onChange={(e) => onInput?.(t.k, e.target.value)}
          />
        );
      if (mode === 'edit')
        return (
          <button key={key} id={id} type="button" data-k={t.k} className={`fv${v ? '' : ' is-empty'}${on}`} title={`${t.k} 칸으로`} onClick={() => onField?.(t.k)}>
            {v || t.k}
          </button>
        );
      return v ? (
        <span key={key} id={id} className="fv">
          {v}
        </span>
      ) : (
        <span key={key} id={id} className="fv is-empty">
          {t.k}
        </span>
      );
    }
    if (t.t === 'r') {
      const v = who(t.role)?.inputs?.[t.k];
      return v ? (
        <span key={key} className="rv">
          {v}
        </span>
      ) : (
        <span key={key} className="rv is-empty" title={`${roleName(t.role)}이 서명할 때 채워요`}>
          {roleName(t.role)} · {t.k}
        </span>
      );
    }
    const s = who(t.role);
    const signed = s?.status === '서명' && s.signature;
    return (
      <span
        key={key}
        id={spotId(t.role, t.i)}
        className={`sg${signed ? ' is-ok' : ''}${!signed && t.role === '갑' && hqTurn ? ' is-hq' : ''}`}
        title={signed ? `${roleName(t.role)} ${s?.name ?? ''} 서명` : undefined}
      >
        {signed ? <img src={s!.signature!} alt={`${s?.name ?? t.role} 서명`} /> : `${t.role === '갑' && hqTurn ? '본사 서명할 곳' : `${roleName(t.role)} 서명`}`}
      </span>
    );
  };
  return (
    <article className={`tb-contract-paper is-${mode} ${className ?? ''}`}>
      {lines.map((l, n) => {
        if (l.kind === 'gap') return <div key={n} className="g" aria-hidden="true" />;
        if (l.kind === 'h')
          return (
            <h3 key={n} id={l.id} className="h">
              {l.toks.map(tok)}
            </h3>
          );
        if (l.kind === 'a')
          return (
            <p key={n} id={l.id} className="a">
              <b>{l.label}</b> {l.toks.map(tok)}
            </p>
          );
        return (
          <p key={n} className={n === 0 ? 't' : undefined}>
            {l.toks.map(tok)}
          </p>
        );
      })}
    </article>
  );
});

/** 문서 안 한 곳으로 부드럽게 옮기고 잠깐 표시 */
export function jumpTo(id: string, box?: HTMLElement | null) {
  const el = document.getElementById(id);
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.add('is-flash');
  window.setTimeout(() => el.classList.remove('is-flash'), 1200);
  if (box && el instanceof HTMLInputElement) el.focus({ preventScroll: true });
}

/** 문서 종이를 불러오는 동안 */
export function PaperSk() {
  return (
    <div className="tb-contract-paper is-sk" aria-busy="true" aria-label="문서를 불러오는 중">
      {[72, 100, 96, 100, 64, 0, 88, 100, 92, 100, 80, 0, 100, 96, 70].map((w, i) =>
        w ? <i key={i} style={{ width: `${w}%` }} /> : <span key={i} className="g" />,
      )}
    </div>
  );
}
