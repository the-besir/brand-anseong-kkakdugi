'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * 화면 아래에 잠깐 뜨는 안내 (본사 · 점주 공용, 한 가지 모양).
 * 어디서든 toast('저장했어요') 로 부르고, 화면에는 루트 레이아웃의 <Toaster /> 하나가 그린다.
 * kind 를 주면 왼쪽에 색 점(ok 초록 · err 빨강)이 붙는다.
 */
export type ToastKind = 'info' | 'ok' | 'err';
type State = { id: number; message: string; kind: ToastKind; ms: number } | null;

let state: State = null;
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function toast(message: string, opt?: number | { ms?: number; kind?: ToastKind }) {
  const o = typeof opt === 'number' ? { ms: opt } : (opt ?? {});
  state = { id: ++seq, message, kind: o.kind ?? 'info', ms: o.ms ?? 2600 };
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** 루트 레이아웃에 한 번만 둔다 */
export function Toaster() {
  const t = useSyncExternalStore(subscribe, () => state, () => null);
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    if (!t) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 새 알림이 오면 보이고 시간이 지나면 숨긴다
    setShown(t.id);
    const h = setTimeout(() => setShown((x) => (x === t.id ? null : x)), t.ms);
    return () => clearTimeout(h);
  }, [t]);
  return (
    <div className={`kk-toast ${t && shown === t.id ? 'show' : ''} ${t?.kind ?? 'info'}`} role="status" aria-live="polite">
      {t?.kind && t.kind !== 'info' && <i aria-hidden />}
      <span>{t?.message}</span>
    </div>
  );
}
