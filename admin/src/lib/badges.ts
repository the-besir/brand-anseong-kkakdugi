'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '@the-besir/web/client';

/**
 * 메뉴 배지 건수 (기존 navBadge). 메뉴를 옮길 때와 1분마다 다시 읽는다.
 * 못 읽으면 배지를 숨긴다(메뉴는 그대로 쓸 수 있게).
 */
export function useBadges(): Record<string, number> {
  const pathname = usePathname();
  const [bd, setBd] = useState<Record<string, number>>({});
  useEffect(() => {
    let alive = true;
    const load = () =>
      api<Record<string, number>>('badges')
        .then((r) => alive && setBd(r ?? {}))
        .catch(() => alive && setBd({}));
    void load();
    const t = setInterval(load, 60_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [pathname]);
  return bd;
}

/** 99 넘으면 99+ */
export const badgeText = (n: number) => (n > 99 ? '99+' : String(n));
