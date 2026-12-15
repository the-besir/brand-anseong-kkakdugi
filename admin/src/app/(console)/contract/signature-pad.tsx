'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export interface SignaturePadHandle {
  clear: () => void;
  /** 서명했으면 PNG data URL, 아니면 null */
  value: () => string | null;
}

/** 기존 점주앱 sigInit: 손가락 · 마우스로 서명하는 흰 캔버스 */
export const SignaturePad = forwardRef<SignaturePadHandle>(function SignaturePad(_, ref) {
  const cv = useRef<HTMLCanvasElement>(null);
  const inked = useRef(false);

  useEffect(() => {
    const el = cv.current!;
    const c = el.getContext('2d')!;
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = '#111';
    let down = false;
    let lx = 0;
    let ly = 0;
    const pos = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      return [((e.clientX - r.left) * el.width) / r.width, ((e.clientY - r.top) * el.height) / r.height];
    };
    const start = (e: PointerEvent) => {
      down = true;
      [lx, ly] = pos(e);
      el.setPointerCapture(e.pointerId);
      inked.current = true;
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (!down) return;
      const [x, y] = pos(e);
      c.beginPath();
      c.moveTo(lx, ly);
      c.lineTo(x, y);
      c.stroke();
      lx = x;
      ly = y;
      e.preventDefault();
    };
    const end = () => {
      down = false;
    };
    el.addEventListener('pointerdown', start);
    el.addEventListener('pointermove', move);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.addEventListener(t, end));
    return () => {
      el.removeEventListener('pointerdown', start);
      el.removeEventListener('pointermove', move);
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => el.removeEventListener(t, end));
    };
  }, []);

  useImperativeHandle(ref, () => ({
    clear: () => {
      const el = cv.current!;
      el.getContext('2d')!.clearRect(0, 0, el.width, el.height);
      inked.current = false;
    },
    value: () => (inked.current ? cv.current!.toDataURL('image/png') : null),
  }));

  return (
    <canvas
      ref={cv}
      width={600}
      height={220}
      aria-label="서명 칸"
      style={{
        width: '100%',
        height: 150,
        background: '#fff',
        border: '1px dashed #bbb',
        borderRadius: 12,
        touchAction: 'none',
        marginTop: 4,
      }}
    />
  );
});
