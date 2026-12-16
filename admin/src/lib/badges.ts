'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@the-besir/web/client';

/**
 * 메뉴 배지 건수 (기존 navBadge). 1분마다 다시 읽고, 메뉴를 옮길 때는 15초가 지났을 때만 다시 읽는다
 * (승인 · 발주 처리 뒤 화면을 옮기면 곧 맞춰지게). 못 읽으면 배지를 숨긴다(메뉴는 그대로 쓸 수 있게).
 */
const MIN_GAP = 15_000;
export function useBadges(): Record<string, number> {
  const pathname = usePathname();
  const [bd, setBd] = useState<Record<string, number>>({});
  const lastAt = useRef(0);
  const load = useCallback(() => {
    lastAt.current = Date.now();
    api<Record<string, number>>('badges')
      .then((r) => setBd(r ?? {}))
      .catch(() => setBd({}));
  }, []);
  useEffect(() => {
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (Date.now() - lastAt.current >= MIN_GAP) load();
  }, [pathname, load]);
  return bd;
}

/** 99 넘으면 99+ */
export const badgeText = (n: number) => (n > 99 ? '99+' : String(n));
