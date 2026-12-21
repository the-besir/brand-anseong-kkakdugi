'use client';

import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '@the-besir/ui';
import type { HqMenuKey } from '@the-besir/shared';
import { useOption } from '@/design/options';
import { ACCESS_DESC, ACCESS_LONG, ACCESS_NAME, LEVELS, MENU_GROUPS, MENU_KEYS, menuName, type Access } from './model';

/* =====================================================================
 * 직원 메뉴 권한 고치기 (본사 계정 팝업 안). 선택지 settings_perm
 *   A 세 칸 판: 수정할 수 있어요 · 볼 수만 있어요 · 안 보여요 세 칸에 메뉴를 놓는다. 메뉴를 누르면 단계를 고른다
 *   B 메뉴 묶음: 사이드 메뉴 묶음대로, 줄마다 안 보임 · 보기 · 수정 (옛 화면 표를 묶음 · 아이콘으로 정리)
 * 바꾼 메뉴는 점선 테두리 + '바뀜'. 저장은 팝업 아래 버튼 (옛 화면과 같은 users/:id/permissions)
 * ===================================================================== */

type Perms = Record<string, Access>;
const lvOf = (p: Perms, k: string): Access => p[k] ?? 'NONE';
const ICON = (k: HqMenuKey) => k as IconName;

/** 권한 단계 세 칸 막대 + 숫자 (목록 · 팝업 머리에서 같이 쓴다) */
export function AccessBar({ p, keys = MENU_KEYS, full }: { p: Perms; keys?: string[]; full?: boolean }) {
  const c = { WRITE: 0, READ: 0, NONE: 0 } as Record<Access, number>;
  for (const k of keys) c[full ? 'WRITE' : lvOf(p, k)]++;
  return (
    <span className="tb-settings-abar">
      <span className="b" aria-hidden="true">
        {LEVELS.map((lv) => (c[lv] ? <i key={lv} className={`is-${lv.toLowerCase()}`} style={{ flexGrow: c[lv] }} /> : null))}
      </span>
      <span className="t">{full ? '모든 메뉴 수정' : `수정 ${c.WRITE} · 보기 ${c.READ}`}</span>
    </span>
  );
}

export function PermEditor({ perms, orig, onSet }: { perms: Perms; orig: Perms; onSet: (k: string, a: Access) => void }) {
  const v = useOption('settings_perm');
  return v === 'b' ? <PermRows perms={perms} orig={orig} onSet={onSet} /> : <PermBoard perms={perms} orig={orig} onSet={onSet} />;
}

/* ---------- A 세 칸 판 ---------- */
function PermBoard({ perms, orig, onSet }: { perms: Perms; orig: Perms; onSet: (k: string, a: Access) => void }) {
  return (
    <div className="tb-settings-pb">
      {LEVELS.map((lv) => {
        const keys = MENU_KEYS.filter((k) => lvOf(perms, k) === lv);
        return (
          <section key={lv} className={`tb-settings-pb-col is-${lv.toLowerCase()}`} aria-label={ACCESS_LONG[lv]}>
            <header>
              <i className={`tb-settings-key is-${lv.toLowerCase()}`} aria-hidden="true" />
              <h4>{ACCESS_LONG[lv]}</h4>
              <span className="n">{keys.length}</span>
            </header>
            <p className="d">{ACCESS_DESC[lv]}</p>
            <ul>
              {keys.map((k) => (
                <li key={k}>
                  <MenuChip k={k} lv={lv} changed={lvOf(orig, k) !== lv} onSet={(a) => onSet(k, a)} />
                </li>
              ))}
              {!keys.length ? <li className="e">없어요</li> : null}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** 메뉴 칩: 누르면 세 단계 중에서 고르는 작은 목록이 뜬다 (팝업 스크롤에 잘리지 않게 화면 기준으로 띄운다) */
function MenuChip({ k, lv, changed, onSet }: { k: HqMenuKey; lv: Access; changed: boolean; onSet: (a: Access) => void }) {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!at) return;
    const out = (e: PointerEvent) => {
      if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setAt(null);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setAt(null);
        btn.current?.focus();
      }
    };
    const away = () => setAt(null);
    document.addEventListener('pointerdown', out);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', away);
    document.querySelector('.tb-settings-dlg-b')?.addEventListener('scroll', away);
    pop.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', out);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('resize', away);
      document.querySelector('.tb-settings-dlg-b')?.removeEventListener('scroll', away);
    };
  }, [at]);
  const open = () => {
    if (at) return setAt(null);
    const r = btn.current!.getBoundingClientRect();
    const h = 3 * 52 + 8;
    const top = r.bottom + 4 + h > window.innerHeight - 8 ? r.top - 4 - h : r.bottom + 4;
    setAt({ top, left: Math.min(r.left, window.innerWidth - 248) });
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`tb-settings-chip ${changed ? 'is-changed' : ''}`}
        aria-haspopup="menu"
        aria-expanded={!!at}
        onClick={open}
        title={`${menuName(k)} · ${ACCESS_NAME[lv]}${changed ? ' · 바뀜' : ''}`}
      >
        <Icon name={ICON(k)} size={16} />
        {menuName(k)}
        {changed ? <span className="c">바뀜</span> : null}
      </button>
      {at ? (
        <div ref={pop} className="tb-pop tb-settings-pop" role="menu" aria-label={`${menuName(k)} 권한`} style={{ top: at.top, left: at.left }}>
          {LEVELS.map((a) => (
            <button
              key={a}
              type="button"
              role="menuitemradio"
              aria-checked={a === lv}
              onClick={() => {
                onSet(a);
                setAt(null);
                btn.current?.focus();
              }}
            >
              <i className={`tb-settings-key is-${a.toLowerCase()}`} aria-hidden="true" />
              <span className="n">
                {ACCESS_LONG[a]}
                <span className="d">{ACCESS_DESC[a]}</span>
              </span>
              {a === lv ? <Icon name="check" size={16} /> : null}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

/* ---------- B 메뉴 묶음 ---------- */
const ROW_LEVELS: Access[] = ['NONE', 'READ', 'WRITE'];
function PermRows({ perms, orig, onSet }: { perms: Perms; orig: Perms; onSet: (k: string, a: Access) => void }) {
  return (
    <div className="tb-settings-pr">
      {MENU_GROUPS.map((g) => (
        <section key={g.label} className="tb-settings-pr-g" aria-label={g.label}>
          <header>
            <h4>{g.label}</h4>
            <span className="a">
              {ROW_LEVELS.map((a) => (
                <button key={a} type="button" className="tb-btn tb-btn-text" onClick={() => g.keys.forEach((k) => onSet(k, a))}>
                  모두 {ACCESS_NAME[a]}
                </button>
              ))}
            </span>
          </header>
          {g.keys.map((k) => {
            const lv = lvOf(perms, k);
            const changed = lvOf(orig, k) !== lv;
            return (
              <div key={k} className={`tb-settings-pr-r ${changed ? 'is-changed' : ''} is-${lv.toLowerCase()}`}>
                <span className="m">
                  <Icon name={ICON(k)} size={16} />
                  {menuName(k)}
                  {changed ? <span className="c">바뀜</span> : null}
                </span>
                <span className="tb-seg" role="radiogroup" aria-label={`${menuName(k)} 권한`}>
                  {ROW_LEVELS.map((a) => (
                    <button key={a} type="button" role="radio" aria-checked={lv === a} aria-pressed={lv === a} onClick={() => onSet(k, a)}>
                      {ACCESS_NAME[a]}
                    </button>
                  ))}
                </span>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
