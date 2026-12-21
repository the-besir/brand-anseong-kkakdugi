'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { DEV, useSkin } from './skin';
import { useUrlParam } from './url-param';
import { OPTIONS, setOption, useOption, type OptKey, type OptVal } from './options';
import { NOTES, type Note } from './notes-data';

/**
 * 화면 위 코멘트 핀 (개발 모드 · 2차 시안에서만).
 * 2026-12-19 사용자: '선택지 막대로 보면 오래 걸린다. 코멘트를 페이지에 직접 남겨서 눌러 볼 수 있게, 어디인지 표시도'.
 *  - 코멘트는 design/notes-data.ts 에 화면 주소 · 탭 · 가리킬 요소(CSS 선택자)와 함께 적는다
 *  - 핀(번호)을 누르면 코멘트가 열리고, 가리키는 곳에 테두리가 생긴다
 *  - opt 가 있으면 코멘트 안에서 다른 안으로 바로 바꿔 볼 수 있다
 */
type Placed = { n: Note; i: number; x: number; y: number; box: DOMRect | null };

function OptButtons<K extends OptKey>({ k }: { k: K }) {
  const cur = useOption(k);
  return (
    <div className="tb-note-opts">
      {OPTIONS[k].pick.map(([v, name, note]) => (
        <button key={v} type="button" title={note} aria-pressed={v === cur} onClick={() => setOption(k, v as OptVal<K>)}>
          {name}
        </button>
      ))}
    </div>
  );
}

export function NotePins() {
  const skin = useSkin();
  const path = usePathname();
  const tab = useUrlParam('tab');
  const [open, setOpen] = useState<string | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);

  const here = NOTES.filter((n) => n.at === path && (!n.tab || n.tab.includes(tab)));
  const key = here.map((n) => n.id).join(',');

  useEffect(() => {
    if (!DEV || skin !== 'n' || !here.length) {
      setPlaced([]);
      return;
    }
    let raf = 0;
    const place = () => {
      const out: Placed[] = [];
      here.forEach((n, i) => {
        const el = document.querySelector(n.sel);
        const r = el?.getBoundingClientRect() ?? null;
        if (!r || (!r.width && !r.height)) return;
        // 화면 오른쪽 끝에 붙는 요소면 핀이 화면 밖으로 나가 좁은 화면이 옆으로 밀린다 → 화면 안으로 당긴다
        out.push({ n, i, x: Math.min(r.right, document.documentElement.clientWidth - 12) + window.scrollX, y: r.top + window.scrollY, box: r });
      });
      setPlaced((prev) => (JSON.stringify(prev.map((p) => [p.n.id, Math.round(p.x), Math.round(p.y)])) === JSON.stringify(out.map((p) => [p.n.id, Math.round(p.x), Math.round(p.y)])) ? prev : out));
    };
    const loop = () => {
      place();
      raf = window.setTimeout(loop, 600) as unknown as number;
    };
    loop();
    window.addEventListener('resize', place);
    return () => {
      window.clearTimeout(raf);
      window.removeEventListener('resize', place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [skin, key]);

  if (!DEV || skin !== 'n' || !placed.length) return null;
  const cur = placed.find((p) => p.n.id === open);

  return (
    <div className="tb-notes" aria-label="작업 코멘트">
      {cur?.box && (
        <span
          className="tb-note-ring"
          style={{ left: cur.box.left + window.scrollX - 4, top: cur.box.top + window.scrollY - 4, width: Math.min(cur.box.width + 8, document.documentElement.clientWidth - cur.box.left + 4), height: cur.box.height + 8 }}
        />
      )}
      {placed.map((p) => (
        <button
          key={p.n.id}
          type="button"
          className="tb-note-pin"
          aria-pressed={open === p.n.id}
          aria-label={`코멘트 ${p.i + 1}: ${p.n.title}`}
          style={{ left: p.x - 12, top: p.y - 12 }}
          onClick={() => setOpen(open === p.n.id ? null : p.n.id)}
        >
          {p.i + 1}
        </button>
      ))}
      {cur && (
        <div className="tb-note-card" role="dialog" aria-label={cur.n.title} style={{ left: Math.max(16, Math.min(cur.x - 340, window.innerWidth - 376)), top: cur.y + 20 }}>
          <div className="tb-note-h">
            <b>
              {cur.i + 1}. {cur.n.title}
            </b>
            <button type="button" aria-label="닫기" onClick={() => setOpen(null)}>
              닫기
            </button>
          </div>
          {cur.n.body.map((t, j) => (
            <p key={j}>{t}</p>
          ))}
          {cur.n.opt && OPTIONS[cur.n.opt] ? <OptButtons k={cur.n.opt} /> : null}
        </div>
      )}
      <div className="tb-note-count">코멘트 {placed.length}개 · 번호를 눌러 보세요</div>
    </div>
  );
}
