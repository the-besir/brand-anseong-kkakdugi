'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { ACTIVE, DEV } from './skin-active';

/**
 * 리뉴얼 시안 전환.
 * - 시안은 실제 페이지에서 아래 전환 버튼으로 바꿔 본다 (개발 모드에서만 보인다).
 * - 고른 시안은 ACTIVE 에 적는다. 그 전까지 ACTIVE 는 'orig'(지금 화면) 그대로 둔다.
 * - 처음엔 넓은 화면(861px~)만 다뤘다. 2026-12-19 사용자 요청('모바일은 PC에 맞춰서 적용')으로 좁은 화면도 같은 시안을 쓴다.
 */
export const SKINS = [
  { key: 'orig', label: '원본', note: '지금 화면' },
  { key: 'a', label: '1차', note: '표 위주 (거절됨, 비교용)' },
  { key: 'n', label: '2차', note: '흐름 차트와 면 중심' },
] as const;
export type Skin = (typeof SKINS)[number]['key'];

export { ACTIVE };

const KEY = 'tb.skin';
const EVT = 'tb:skin';
export const WIDE = '(min-width: 861px)';
// 개발 모드이거나, 시안 검토용으로 만든 빌드(SKIN_SWITCH=1)일 때만 전환 버튼이 보인다
export { DEV };
const isSkin = (v: unknown): v is Skin => SKINS.some((s) => s.key === v);

/** 주소의 ?skin=a 처럼 시안을 바로 여는 링크 */
function fromUrl(): Skin | null {
  const v = new URLSearchParams(window.location.search).get('skin');
  return isSkin(v) ? v : null;
}
function stored(): Skin {
  if (!DEV) return ACTIVE;
  const u = fromUrl();
  if (u) return u;
  try {
    const v = localStorage.getItem(KEY);
    return isSkin(v) ? v : ACTIVE;
  } catch {
    return ACTIVE;
  }
}
function read(): Skin {
  // 1차는 전환에서 뺐다 (2026-12-20 사용자 '원본이랑 지금이랑만 비교'). 예전에 1차를 골라 둔 경우도 2차로
  const s = stored();
  return s === 'a' ? 'n' : s;
}
/** 전환 버튼에 보이는 시안: 원본 · 2차만 */
const SHOWN = SKINS.filter((s) => s.key !== 'a');
function subscribe(cb: () => void) {
  const mq = window.matchMedia(WIDE);
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', cb);
  mq.addEventListener('change', cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('storage', cb);
    mq.removeEventListener('change', cb);
  };
}

export function setSkin(s: Skin) {
  try {
    localStorage.setItem(KEY, s);
  } catch {}
  // 주소에도 적어 둔다: 주소를 복사하면 지금 보는 시안이 그대로 열린다
  const u = new URL(window.location.href);
  u.searchParams.set('skin', s);
  window.history.replaceState(window.history.state, '', u.toString());
  window.dispatchEvent(new Event(EVT));
}

/** 지금 보이는 시안. 서버에서는 ACTIVE */
export function useSkin(): Skin {
  const skin = useSyncExternalStore(subscribe, read, () => ACTIVE);
  // 새 스타일이 기존 전역 스타일(바탕색 등)을 덮을 수 있게 html 에 표시한다
  useEffect(() => {
    const el = document.documentElement;
    if (skin === 'orig') el.removeAttribute('data-tb');
    else el.setAttribute('data-tb', skin);
    // 링크(?skin=)로 들어왔으면 다른 메뉴로 옮겨 가도 그 시안이 이어지게 기억해 둔다
    if (DEV && fromUrl() === skin) {
      try {
        localStorage.setItem(KEY, skin);
      } catch {}
    }
  }, [skin]);
  return skin;
}

/** 시안 전환 버튼. 개발 모드에서 보인다 (좁은 화면은 설명 글을 뺀다) */
export function SkinSwitch() {
  const skin = useSkin();
  const wide = useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener('change', cb);
      return () => mq.removeEventListener('change', cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
  if (!DEV) return null;
  const cur = SKINS.find((s) => s.key === skin)!;
  return (
    <div className="tb-skinsw" role="group" aria-label="시안 전환">
      <span className="tb-skinsw-t">시안</span>
      {SHOWN.map((s) => (
        <button key={s.key} type="button" aria-pressed={s.key === skin} title={s.note} onClick={() => setSkin(s.key)}>
          {s.label}
        </button>
      ))}
      {wide ? <span className="tb-skinsw-n">{cur.note}</span> : null}
    </div>
  );
}
