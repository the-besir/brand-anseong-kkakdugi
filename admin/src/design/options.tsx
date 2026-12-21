'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as RPointerEvent } from 'react';
import { Icon } from '@the-besir/ui';
import { usePathname } from 'next/navigation';
import { DEV, useSkin } from './skin';
import { useUrlParam } from './url-param';
import { PAGE_OPTS } from './opts';


/**
 * 고를 것 목록: 부품 하나의 모양처럼 화면 전체보다 작은 결정을 실제 화면에서 바꿔 보고 고른다.
 *  - 선택지는 화면마다 design/opts/<메뉴>.ts 에 적고, 화면 코드는 useOption('이름') 으로 지금 값을 읽는다
 *  - 기본값은 언제나 첫 번째(골라 둔 시안). 주소에 ?dash_top=b 처럼 붙이면 그 선택지로 바로 열린다
 *  - at(주소) · tab(?tab= 값)이 맞는 화면에서만 아래 막대에 보인다
 *  - 고른 뒤에는 그 모양을 코드에 굳히고 여기 항목과 나머지 선택지 코드를 지운다
 */
export type OptDef = {
  label: string;
  /** 이 선택지가 보일 주소 (예: '/', '/acct', '/mkt/reply'). '*' 는 모든 화면 */
  at: string;
  /** 이 탭들에서만 보인다 (주소 ?tab= 값). 기본 탭은 '' 도 넣는다. 없으면 그 주소 어디서나 */
  tab?: readonly string[];
  pick: readonly (readonly [string, string, string])[];
};
export const OPTIONS: Record<string, OptDef> = { ...PAGE_OPTS };

export type OptKey = keyof typeof OPTIONS;
export type OptVal<K extends OptKey> = (typeof OPTIONS)[K]['pick'][number][0];

const EVT = 'tb:opt';
const storeKey = (k: OptKey) => `tb.opt.${k}`;
const valid = (k: OptKey, v: unknown): v is string => OPTIONS[k].pick.some((p) => p[0] === v);

function read(k: OptKey): string {
  const first = OPTIONS[k].pick[0][0];
  if (!DEV) return first;
  const u = new URLSearchParams(window.location.search).get(k);
  if (valid(k, u)) return u;
  try {
    const v = localStorage.getItem(storeKey(k));
    return valid(k, v) ? v : first;
  } catch {
    return first;
  }
}
function subscribe(cb: () => void) {
  window.addEventListener(EVT, cb);
  window.addEventListener('storage', cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener('storage', cb);
  };
}

export function setOption<K extends OptKey>(k: K, v: OptVal<K>) {
  try {
    localStorage.setItem(storeKey(k), v);
  } catch {}
  // 주소에도 적어 둔다: 주소를 복사하면 지금 보는 선택지가 그대로 열린다
  const u = new URL(window.location.href);
  u.searchParams.set(k, v);
  window.history.replaceState(window.history.state, '', u.toString());
  window.dispatchEvent(new Event(EVT));
}

/** 지금 고른 선택지. 서버 · 운영에서는 언제나 첫 번째(지금 모양) */
export function useOption<K extends OptKey>(k: K): OptVal<K> {
  return useSyncExternalStore(
    subscribe,
    () => read(k),
    () => OPTIONS[k].pick[0][0],
  ) as OptVal<K>;
}

function Row<K extends OptKey>({ k }: { k: K }) {
  const cur = useOption(k);
  const o = OPTIONS[k];
  return (
    <div className="tb-optp-r" role="group" aria-label={o.label}>
      <span className="tb-optp-l">{o.label}</span>
      <span className="tb-optp-b">
        {o.pick.map(([v, name, note]) => (
          <button key={v} type="button" aria-pressed={v === cur} title={note} onClick={() => setOption(k, v as OptVal<K>)}>
            {name}
          </button>
        ))}
      </span>
      <span className="tb-optp-n">{o.pick.find((p) => p[0] === cur)?.[2]}</span>
    </div>
  );
}

/** 지금 화면(주소 · 탭)에 걸린 선택지만 */
function useHere(): OptKey[] {
  const path = usePathname();
  const tab = useUrlParam('tab');
  return (Object.keys(OPTIONS) as OptKey[]).filter((k) => {
    const o = OPTIONS[k];
    return (o.at === '*' || o.at === path) && (!o.tab || o.tab.includes(tab));
  });
}

/** 막대 자리 · 접힘 (이 브라우저에만). 화면을 가리면 끌어서 옮기거나 접는다 */
const POS_KEY = 'tb.optp.pos';
const FOLD_KEY = 'tb.optp.fold';
type Pos = { x: number; y: number } | null;
const loadPos = (): Pos => {
  try {
    const v = JSON.parse(localStorage.getItem(POS_KEY) ?? 'null');
    return v && typeof v.x === 'number' && typeof v.y === 'number' ? v : null;
  } catch {
    return null;
  }
};
/** 아래에 붙은 묻는 칸 같은 것들이 막대 자리를 다시 재도록 알린다 */
const moved = () => void window.dispatchEvent(new Event('tb:optp'));

/** 고를 것 목록. 개발 모드에서, 선택지가 걸려 있는 시안(2차)을 볼 때만 보인다 */
export function OptionPicker() {
  const skin = useSkin();
  const here = useHere();
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Pos>(null);
  const [fold, setFold] = useState(false);
  useEffect(() => {
    setPos(loadPos());
    try {
      setFold(localStorage.getItem(FOLD_KEY) === '1');
    } catch {}
  }, []);
  // 창 크기가 바뀌어 화면 밖으로 나가면 안쪽으로 당긴다
  const clamp = (p: { x: number; y: number }) => {
    const r = box.current?.getBoundingClientRect();
    const w = r?.width ?? 0;
    const h = r?.height ?? 0;
    return { x: Math.round(Math.min(Math.max(8, p.x), window.innerWidth - w - 8)), y: Math.round(Math.min(Math.max(8, p.y), window.innerHeight - h - 8)) };
  };
  useEffect(() => {
    if (!pos) return;
    const f = () => setPos((p) => (p ? clamp(p) : p));
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, [pos]);
  useEffect(() => void moved(), [pos, fold]);

  if (!DEV || skin !== 'n' || !here.length) return null;

  const save = (p: Pos) => {
    setPos(p);
    try {
      if (p) localStorage.setItem(POS_KEY, JSON.stringify(p));
      else localStorage.removeItem(POS_KEY);
    } catch {}
  };
  const toggle = () => {
    setFold((v) => {
      try {
        localStorage.setItem(FOLD_KEY, v ? '0' : '1');
      } catch {}
      return !v;
    });
  };
  const drag = (e: RPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !box.current) return;
    e.preventDefault();
    const r = box.current.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    let last: { x: number; y: number } | null = null;
    const mv = (ev: PointerEvent) => {
      last = clamp({ x: ev.clientX - dx, y: ev.clientY - dy });
      setPos(last);
    };
    const up = () => {
      el.removeEventListener('pointermove', mv);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      if (last) save(last);
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const style = pos ? { left: pos.x, top: pos.y, bottom: 'auto', transform: 'none' } : undefined;

  return (
    <div ref={box} className={`tb-optp ${fold ? 'is-fold' : ''} ${pos ? 'is-moved' : ''}`} aria-label="고를 것" style={style}>
      <div className="tb-optp-h">
        <button type="button" className="tb-optp-grip" onPointerDown={drag} aria-label="끌어서 옮기기" title="끌어서 옮기기">
          <Icon name="grip" size={16} />
          <span>고를 것 {here.length}</span>
        </button>
        {pos ? (
          <button type="button" className="tb-optp-x" onClick={() => save(null)} title="처음 자리(아래 가운데)로">
            제자리
          </button>
        ) : null}
        <button type="button" className="tb-optp-x" onClick={toggle} aria-expanded={!fold}>
          {fold ? '펼치기' : '접기'}
        </button>
      </div>
      {fold
        ? null
        : here.map((k) => (
            <Row key={k} k={k} />
          ))}
    </div>
  );
}
