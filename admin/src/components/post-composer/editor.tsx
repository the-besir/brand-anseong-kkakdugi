'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

/** 매장마다 바뀌는 말({매장} · {지역} …)을 색 있는 낱말로 보여 주는 글 칸. 값은 그대로 '{매장}' 글자다 */

export interface VarEditorRef {
  insert: (name: string) => void;
}
const RE = (vars: string[]) => new RegExp(`\\{(${vars.join('|')})\\}`, 'g');

function read(el: Node): string {
  let o = '';
  const walk = (n: Node) =>
    n.childNodes.forEach((c) => {
      if (c.nodeType === 3) o += (c as Text).data;
      else if ((c as HTMLElement).dataset?.k) o += `{${(c as HTMLElement).dataset.k}}`;
      else if (c.nodeName === 'BR') o += '\n';
      else {
        if ((c.nodeName === 'DIV' || c.nodeName === 'P') && o && !o.endsWith('\n')) o += '\n';
        walk(c);
      }
    });
  walk(el);
  return o.replace(/\u00a0/g, ' ');
}

export const VarEditor = forwardRef<
  VarEditorRef,
  { value: string; vars: string[]; /** 낱말 자리에 보일 글자 */ show: (name: string) => string; one: boolean; onChange: (v: string) => void; label: string; placeholder: string }
>(function VarEditor({ value, vars, show, one, onChange, label, placeholder }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const last = useRef<string | null>(null);
  const sel = useRef<Range | null>(null);
  const names = vars.map(show).join('|');

  const chip = (k: string) => {
    const s = document.createElement('span');
    s.className = 'pc-v';
    s.contentEditable = 'false';
    s.dataset.k = k;
    s.textContent = show(k);
    return s;
  };
  // 밖에서 바뀐 값만 다시 그린다 (치는 중에 그리면 한글 조합이 끊긴다)
  useEffect(() => {
    const box = el.current;
    if (!box || last.current === `${names}\n${value}`) return;
    last.current = `${names}\n${value}`;
    box.replaceChildren();
    sel.current = null;
    let at = 0;
    for (const m of value.matchAll(RE(vars))) {
      if (m.index > at) box.append(value.slice(at, m.index));
      box.append(chip(m[1]));
      at = m.index + m[0].length;
    }
    if (at < value.length) box.append(value.slice(at));
  }, [value, names]); // eslint-disable-line react-hooks/exhaustive-deps
  // plaintext-only 를 모르는 브라우저
  useEffect(() => {
    if (el.current && !el.current.isContentEditable) el.current.contentEditable = 'true';
  }, []);
  useEffect(() => {
    const keep = () => {
      const s = getSelection();
      if (s?.rangeCount && el.current?.contains(s.getRangeAt(0).commonAncestorContainer)) sel.current = s.getRangeAt(0).cloneRange();
    };
    document.addEventListener('selectionchange', keep);
    return () => document.removeEventListener('selectionchange', keep);
  }, []);

  const emit = () => {
    const box = el.current!;
    const v = read(box);
    if (!v.trim() && !box.querySelector('[data-k]') && /^\n*$/.test(v)) {
      if (box.childNodes.length) box.replaceChildren();
      last.current = `${names}\n`;
      return onChange('');
    }
    last.current = `${names}\n${v}`;
    onChange(v);
  };
  useImperativeHandle(ref, () => ({
    insert: (k) => {
      const box = el.current!;
      const c = chip(k);
      const r = sel.current;
      if (r && box.contains(r.commonAncestorContainer)) {
        r.deleteContents();
        r.insertNode(c);
      } else box.append(c);
      const after = document.createRange();
      after.setStartAfter(c);
      after.collapse(true);
      box.focus();
      const s = getSelection();
      s?.removeAllRanges();
      s?.addRange(after);
      sel.current = after.cloneRange();
      emit();
    },
  }));

  return (
    <div
      ref={el}
      className={`pc-ed${one ? ' pc-one' : ''}`}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-ph={placeholder}
      onInput={emit}
      onPaste={(e) => {
        if (el.current?.contentEditable === 'plaintext-only') return;
        e.preventDefault();
        document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
      }}
    />
  );
});
