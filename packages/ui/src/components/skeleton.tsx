'use client';

import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';

/**
 * 불러오는 동안 보여 주는 뼈대 화면 (스타일은 styles/kk-skel.css).
 * 실제 화면과 같은 자리 · 크기로 회색 막대를 깔아 두어, 다 받으면 그 자리에 내용이 들어온 것처럼 보이게 한다.
 * 화면 읽기 프로그램에는 '불러오는 중'으로만 읽힌다.
 */

type Len = number | string;
const px = (v: Len | undefined) => (typeof v === 'number' ? `${v}px` : v);

/** 막대 하나. w · h 는 숫자면 px */
export function Sk({ w = '100%', h = 12, r, style, className = '' }: { w?: Len; h?: Len; r?: Len; style?: CSSProperties; className?: string }) {
  return <i className={`sk ${className}`} style={{ width: px(w), height: px(h), borderRadius: px(r), ...style }} />;
}

const Inside = createContext(false);

/** 뼈대 묶음의 바깥: 화면 읽기용 '불러오는 중' (안쪽에 또 있으면 한 번만 읽히게 그냥 묶기만) */
export function SkWrap({ label = '불러오는 중', children, className = '' }: { label?: string; children: ReactNode; className?: string }) {
  const inside = useContext(Inside);
  if (inside) return <div className={`skw ${className}`}>{children}</div>;
  return (
    <div className={`skw ${className}`} role="status" aria-busy="true" aria-label={label}>
      <Inside.Provider value={true}>{children}</Inside.Provider>
    </div>
  );
}

// 줄 길이가 모두 같으면 어색해서, 정해진 순서로 조금씩 다르게
const W = ['92%', '74%', '86%', '63%', '80%', '70%', '88%', '58%'];
const wAt = (i: number) => W[i % W.length];

/** 카드 제목 줄 (제목 + 오른쪽 작은 버튼 자리) */
function SkHead({ right = true }: { right?: boolean }) {
  return (
    <div className="sk-hd">
      <Sk w={120} h={14} />
      {right && <Sk w={64} h={22} r={8} />}
    </div>
  );
}

/** 글 몇 줄 */
export function SkLines({ n = 3, h = 11 }: { n?: number; h?: number }) {
  return (
    <div className="sk-lines">
      {Array.from({ length: n }, (_, i) => (
        <Sk key={i} w={i === n - 1 && n > 1 ? '48%' : wAt(i)} h={h} />
      ))}
    </div>
  );
}

/** 숫자 카드 줄 (매출 · 건수 같은 요약 칸) */
export function SkKpis({ n = 4, label }: { n?: number; label?: string }) {
  return (
    <SkWrap label={label}>
      <div className={`grid sk-kpis g${n === 3 ? 3 : n === 2 ? 2 : 4}`}>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="card kpi">
            <Sk w={68} h={11} />
            <Sk w={i % 2 ? '58%' : '70%'} h={26} r={8} style={{ marginTop: 10 }} />
            <Sk w={84} h={10} style={{ marginTop: 10 }} />
          </div>
        ))}
      </div>
    </SkWrap>
  );
}

/** 막대 그래프 카드 */
export function SkChart({ h = 180, bars = 14, title = true, label }: { h?: number; bars?: number; title?: boolean; label?: string }) {
  return (
    <SkWrap label={label}>
      <div className="card">
        {title && <SkHead />}
        <div className="sk-chart" style={{ height: h }}>
          {Array.from({ length: bars }, (_, i) => (
            // 오르내리는 모양이 나오게 고정 높이
            <Sk key={i} h={`${[46, 62, 38, 74, 55, 88, 60, 42, 70, 52, 80, 66, 48, 72][i % 14]}%`} r={6} />
          ))}
        </div>
      </div>
    </SkWrap>
  );
}

/** 표 카드: 머리줄 + rows 줄 */
export function SkTable({ rows = 6, cols = 5, title = true, card = true, label }: { rows?: number; cols?: number; title?: boolean; card?: boolean; label?: string }) {
  const body = (
    <>
      {title && <SkHead />}
      <div className="sk-tbl" style={{ gridTemplateColumns: `minmax(0,1.6fr) repeat(${Math.max(cols - 1, 0)}, minmax(0,1fr))` }}>
        {Array.from({ length: cols }, (_, c) => (
          <Sk key={`h${c}`} w={c ? '55%' : '40%'} h={10} className="sk-th" />
        ))}
        {Array.from({ length: rows * cols }, (_, i) => {
          const c = i % cols;
          return <Sk key={i} w={c ? wAt(i + 3) : wAt(i)} h={12} className={c ? 'sk-num' : ''} />;
        })}
      </div>
    </>
  );
  return <SkWrap label={label}>{card ? <div className="card">{body}</div> : body}</SkWrap>;
}

/** 목록 카드: 왼쪽 동그라미(아이콘 · 사진) + 두 줄 + 오른쪽 작은 칸 */
export function SkList({ rows = 5, avatar = true, title = true, card = true, label }: { rows?: number; avatar?: boolean; title?: boolean; card?: boolean; label?: string }) {
  const body = (
    <>
      {title && <SkHead />}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="sk-li">
          {avatar && <Sk w={34} h={34} r={10} />}
          <div className="sk-lic">
            <Sk w={wAt(i)} h={12} style={{ maxWidth: 260 }} />
            <Sk w={wAt(i + 2)} h={10} style={{ maxWidth: 420 }} />
          </div>
          <Sk w={52} h={20} r={8} />
        </div>
      ))}
    </>
  );
  return <SkWrap label={label}>{card ? <div className="card">{body}</div> : body}</SkWrap>;
}

/** 카드 여러 장 (매장 · 게시물 · 계정 같은 칸들) */
export function SkCards({ n = 6, cols = 3, lines = 3, media = false, label }: { n?: number; cols?: 1 | 2 | 3 | 4; lines?: number; media?: boolean; label?: string }) {
  return (
    <SkWrap label={label}>
      <div className={`grid sk-cards ${cols > 1 ? `g${cols}` : ''}`}>
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className="card">
            {media && <Sk h={120} r={10} style={{ marginBottom: 12 }} />}
            <div className="sk-hd">
              <Sk w={wAt(i + 1)} h={14} style={{ maxWidth: 140 }} />
              <Sk w={40} h={18} r={8} />
            </div>
            <SkLines n={lines} />
          </div>
        ))}
      </div>
    </SkWrap>
  );
}

/** 칩 · 탭 줄 */
export function SkChips({ n = 5 }: { n?: number }) {
  return (
    <div className="sk-chips" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <Sk key={i} w={[56, 72, 64, 84, 60, 70][i % 6]} h={30} r={999} />
      ))}
    </div>
  );
}

/** 입력 양식 (이름표 + 입력칸) */
export function SkForm({ fields = 5, title = true, label }: { fields?: number; title?: boolean; label?: string }) {
  return (
    <SkWrap label={label}>
      <div className="card">
        {title && <SkHead right={false} />}
        <div className="sk-form">
          {Array.from({ length: fields }, (_, i) => (
            <div key={i}>
              <Sk w={70} h={10} />
              <Sk h={36} r={10} style={{ marginTop: 6 }} />
            </div>
          ))}
        </div>
        <div className="sk-hd" style={{ justifyContent: 'flex-end', marginTop: 14, marginBottom: 0 }}>
          <Sk w={88} h={34} r={10} />
        </div>
      </div>
    </SkWrap>
  );
}

/** 달력 (요일 머리 + 6주 칸) */
export function SkCal({ label }: { label?: string }) {
  return (
    <SkWrap label={label}>
      <div className="card">
        <SkHead />
        <div className="sk-cal">
          {Array.from({ length: 7 }, (_, i) => (
            <Sk key={`d${i}`} w="40%" h={10} className="sk-th" />
          ))}
          {Array.from({ length: 35 }, (_, i) => (
            <div key={i} className="sk-day">
              <Sk w={16} h={10} />
              {i % 3 === 0 && <Sk w="80%" h={8} style={{ marginTop: 8 }} />}
              {i % 5 === 1 && <Sk w="60%" h={8} style={{ marginTop: 5 }} />}
            </div>
          ))}
        </div>
      </div>
    </SkWrap>
  );
}

/** 대화 말풍선 (AI 비서 · 상담) */
export function SkChat({ n = 3, label }: { n?: number; label?: string }) {
  return (
    <SkWrap label={label} className="sk-chat">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="sk-bub-wrap">
          <Sk className="sk-bub me" w={[180, 240, 150][i % 3]} h={38} r={16} />
          <div className="sk-bub ai">
            <SkLines n={[3, 2, 4][i % 3]} />
          </div>
        </div>
      ))}
    </SkWrap>
  );
}

/** 지도 영역 */
export function SkMap({ h = 420, label }: { h?: number; label?: string }) {
  return (
    <SkWrap label={label}>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <Sk h={h} r={0} />
      </div>
    </SkWrap>
  );
}

/** 카드 안에 넣는 작은 뼈대 (카드 일부만 다시 불러올 때) */
export function SkBlock({ lines = 3, label }: { lines?: number; label?: string }) {
  return (
    <SkWrap label={label} className="sk-block">
      <SkLines n={lines} />
    </SkWrap>
  );
}

export type SkKind = 'dash' | 'sales' | 'table' | 'list' | 'cards' | 'feed' | 'form' | 'cal' | 'chat' | 'map' | 'detail' | 'tabs-table' | 'tabs-list';

/** 화면 전체 뼈대: 화면 종류별 모양 (loading.tsx 와 첫 불러오기에 쓴다) */
export function SkPage({ kind = 'list', label }: { kind?: SkKind; label?: string }) {
  switch (kind) {
    case 'dash':
      return (
        <SkWrap label={label} className="sk-page">
          <SkKpis n={4} />
          <div className="grid sk-g2">
            <SkChart h={200} />
            <SkList rows={5} avatar={false} />
          </div>
          <SkTable rows={6} cols={5} />
        </SkWrap>
      );
    case 'sales':
      return (
        <SkWrap label={label} className="sk-page">
          <SkChips n={6} />
          <SkKpis n={4} />
          <SkChart h={220} bars={14} />
          <SkTable rows={8} cols={6} />
        </SkWrap>
      );
    case 'table':
      return (
        <SkWrap label={label} className="sk-page">
          <SkTable rows={9} cols={5} />
        </SkWrap>
      );
    case 'tabs-table':
      return (
        <SkWrap label={label} className="sk-page">
          <SkChips n={5} />
          <SkTable rows={8} cols={5} />
        </SkWrap>
      );
    case 'tabs-list':
      return (
        <SkWrap label={label} className="sk-page">
          <SkChips n={4} />
          <SkList rows={6} />
        </SkWrap>
      );
    case 'cards':
      return (
        <SkWrap label={label} className="sk-page">
          <SkCards n={6} cols={3} />
        </SkWrap>
      );
    case 'feed':
      return (
        <SkWrap label={label} className="sk-page">
          <SkChips n={5} />
          <SkCards n={6} cols={3} media />
        </SkWrap>
      );
    case 'form':
      return (
        <SkWrap label={label} className="sk-page">
          <SkForm fields={6} />
        </SkWrap>
      );
    case 'cal':
      return (
        <SkWrap label={label} className="sk-page">
          <SkCal />
        </SkWrap>
      );
    case 'chat':
      return (
        <SkWrap label={label} className="sk-page">
          <SkChat n={3} />
        </SkWrap>
      );
    case 'map':
      return (
        <SkWrap label={label} className="sk-page">
          <SkChips n={4} />
          <SkMap />
        </SkWrap>
      );
    case 'detail':
      return (
        <SkWrap label={label} className="sk-page">
          <SkKpis n={3} />
          <div className="card">
            <SkLines n={6} />
          </div>
        </SkWrap>
      );
    default:
      return (
        <SkWrap label={label} className="sk-page">
          <SkList rows={6} />
        </SkWrap>
      );
  }
}
