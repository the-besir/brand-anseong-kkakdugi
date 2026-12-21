'use client';

import { useSyncExternalStore } from 'react';

/**
 * 주소의 ?이름=값 을 화면 여러 곳(사이드 메뉴 · 페이지)이 같이 읽고 바꾼다.
 * 페이지를 다시 그리지 않고 주소만 바꾸므로, 바꾼 쪽이 알려 줘야 다른 쪽이 따라온다.
 */
const EVT = 'tb:url';

function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener('popstate', cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('popstate', cb);
  };
}

export function useUrlParam(name: string): string {
  return useSyncExternalStore(
    subscribe,
    () => new URLSearchParams(window.location.search).get(name) ?? '',
    () => '',
  );
}

export function setUrlParam(name: string, value: string) {
  const u = new URL(window.location.href);
  if (u.searchParams.get(name) !== value) {
    u.searchParams.set(name, value);
    window.history.replaceState(window.history.state, '', u.toString());
  }
  window.dispatchEvent(new Event(EVT));
}
