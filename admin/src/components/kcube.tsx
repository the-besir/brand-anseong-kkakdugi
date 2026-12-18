import type { CSSProperties } from 'react';

/**
 * 깍두기 3D 큐브 (깍두기 화면 · AI 비서 대화의 깍두기 얼굴). size 는 한 변 px.
 * spin 이면 천천히 돌고, 아니면 살짝 비스듬히 멈춰 있다 (대화가 길어도 무겁지 않게).
 */
export function KCube({ size = 30, spin = false, className = '' }: { size?: number; spin?: boolean; className?: string }) {
  return (
    <span className={`kcube kav ${spin ? 'spin' : ''} ${className}`} style={{ '--cs': `${size}px` } as CSSProperties} aria-hidden>
      <span className="kc">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <i key={n} className={'f' + n} />
        ))}
      </span>
    </span>
  );
}
