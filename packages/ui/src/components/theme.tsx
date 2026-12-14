'use client';

import { useEffect, useState } from 'react';
import { Icon } from './icon';

/**
 * 화면 모드: 밝게 · 어둡게 (예전에 저장된 자동은 한국 시간 7~19시 밝게).
 * 저장 키도 기존과 같은 kk.theme 을 쓴다.
 */
type ThemeMode = 'light' | 'dark' | 'auto';

function readMode(): ThemeMode {
  try {
    const m = localStorage.getItem('kk.theme');
    return m === 'dark' || m === 'auto' ? m : 'light';
  } catch {
    return 'light';
  }
}

function resolve(mode: ThemeMode): 'light' | 'dark' {
  if (mode !== 'auto') return mode;
  const hh =
    Number(
      new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false }).format(
        new Date(),
      ),
    ) % 24;
  return hh >= 7 && hh < 19 ? 'light' : 'dark';
}

function apply(mode: ThemeMode) {
  const t = resolve(mode);
  document.documentElement.setAttribute('data-theme', t);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f6f5f3' : '#08080a');
}

/** <head> 에 넣어 첫 화면부터 테마를 맞춘다(깜빡임 방지). */
export const themeInitScript = `(function(){try{var m=localStorage.getItem('kk.theme')||'light';var t=m;if(m==='auto'){var h=Number(new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Seoul',hour:'numeric',hour12:false}).format(new Date()))%24;t=h>=7&&h<19?'light':'dark'}document.documentElement.setAttribute('data-theme',t)}catch(e){document.documentElement.setAttribute('data-theme','light')}})();`;

/** 라이트 / 다크 토글 스위치. 켜면 다크. 예전에 고른 '자동'은 지금 시간 기준 화면으로 보여 주고, 누르면 밝게·어둡게로 고정된다 */
export function ThemeToggle() {
  const [mode, setMode] = useState<ThemeMode>('light');

  useEffect(() => {
    const m = readMode();
    setMode(m);
    apply(m);
    const timer = setInterval(() => apply(readMode()), 5 * 60_000);
    return () => clearInterval(timer);
  }, []);

  const dark = resolve(mode) === 'dark';
  const toggle = () => {
    const n: ThemeMode = dark ? 'light' : 'dark';
    try {
      localStorage.setItem('kk.theme', n);
    } catch {}
    setMode(n);
    apply(n);
  };

  return (
    <button type="button" role="switch" aria-checked={dark} className="themetgl" onClick={toggle}>
      <Icon name={dark ? 'moon' : 'sun'} size={16} />
      <span className="grow">다크 모드</span>
      <span className={`tgl${dark ? ' on' : ''}`} aria-hidden />
    </button>
  );
}
