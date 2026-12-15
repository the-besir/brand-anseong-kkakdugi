'use client';

import { docParse } from '@the-besir/shared';

/**
 * 전자계약 본문 그리기 (기존 본사앱 renderDocHtml).
 * - 본사 항목은 밑줄로 채운 값, 내가 채울 칸은 입력칸, 다른 서명자 칸은 값(가린 것) 또는 빈칸
 * - 내 서명 자리는 누르면 서명이 들어가는 버튼, 다른 사람 서명 자리는 서명 이미지 또는 빈칸
 */
export function ContractDoc({
  body,
  fields,
  inputs,
  signatures,
  me,
  myInputs,
  onInput,
  applied,
  mySignature,
  onSpot,
}: {
  body: string;
  fields: Record<string, string>;
  inputs: Record<string, Record<string, string>>;
  signatures: Record<string, string>;
  me?: string;
  myInputs?: Record<string, string>;
  onInput?: (key: string, v: string) => void;
  applied?: Set<number>;
  mySignature?: string | null;
  onSpot?: (spot: number) => void;
}) {
  const lines = docParse(body, fields, inputs);
  return (
    <div className="cdoc">
      {lines.map((l, i) => {
        if (l.kind === 'gap') return <div key={i} className="cdoc-gap" />;
        const parts = l.parts.map((p, k) => {
          if (p.t === 'text') return <span key={k}>{p.v}</span>;
          if (p.t === 'hq')
            return p.v ? (
              <u key={k}>{p.v}</u>
            ) : (
              <span key={k} className="cdoc-blank">
                {p.key}
              </span>
            );
          if (p.t === 'input') {
            if (onInput && p.role === me)
              return (
                <input
                  key={k}
                  className="cdoc-in"
                  placeholder={p.key}
                  aria-label={p.key}
                  value={myInputs?.[p.key] ?? ''}
                  onChange={(e) => onInput(p.key, e.target.value)}
                />
              );
            return p.v ? (
              <u key={k}>{p.v}</u>
            ) : (
              <span key={k} className="cdoc-blank">
                {p.key}
              </span>
            );
          }
          if (onSpot && p.role === me) {
            const on = applied?.has(p.spot);
            return (
              <button
                key={k}
                type="button"
                className={`cdoc-spot${on ? ' on' : ''}`}
                onClick={() => onSpot(p.spot)}
              >
                {on && mySignature ? <img src={mySignature} alt="내 서명" /> : '여기에 서명'}
              </button>
            );
          }
          const sg = signatures[p.role];
          return sg ? (
            <img key={k} className="cdoc-sig" src={sg} alt={`${p.role} 서명`} />
          ) : (
            <span key={k} className="cdoc-blank">
              {p.role} 서명
            </span>
          );
        });
        if (l.kind === 'heading') return <h3 key={i} className="cdoc-h">{parts}</h3>;
        return (
          <p key={i} className={l.kind === 'article' ? 'cdoc-p cdoc-art' : 'cdoc-p'}>
            {parts}
          </p>
        );
      })}
    </div>
  );
}
