'use client';

import { useEffect, useState } from 'react';
import type { IconName } from '../icons';
import { Icon } from './icon';

/**
 * 휴대폰 권한: 앱(본사 · 점주)이 쓰는 기기 권한을 한 곳에서 보고 켠다. 본사 설정(/me) · 점주 마이(/my).
 * 앱이 app-bridge/bridge.js 8번(window.kkPerm · 'kk-perm' 이벤트)으로 상태를 알려 주고,
 * 켜기를 누르면 앱이 물어보거나(처음) 휴대폰 설정의 그 화면을 연다(이미 거절 · 설정에서만 바뀌는 것). 돌아오면 앱이 새 상태를 보낸다.
 */
export type PermKey = 'notify' | 'mic' | 'speech' | 'camera' | 'overlay' | 'battery';
type PermValue = 'granted' | 'ask' | 'denied';
interface PermState {
  platform: 'ios' | 'android';
  items: Partial<Record<PermKey, PermValue>>;
}
type W = Window & {
  kkPerm?: (action: string, name?: string) => void;
  __kkPermLast?: PermState;
};

const META: Record<PermKey, [string, string, IconName]> = {
  notify: ['알림', '공지 · 발주 · 승인 같은 소식을 휴대폰 알림으로 받아요', 'bell'],
  mic: ['마이크', '“깍두기야” 부르기 · 말로 묻기', 'mic'],
  speech: ['음성 인식', '말한 내용을 휴대폰 안에서 글로 바꿔요 (무료)', 'spk'],
  camera: ['카메라', '매장 점검 · 게시물 사진을 바로 찍어 올려요', 'eye'],
  overlay: ['다른 앱 위에 표시', '“깍두기야” 하면 다른 앱을 보다가도 바로 열려요', 'open'],
  battery: ['배터리 최적화 제외', '휴대폰 절전 때문에 항상 듣기가 꺼지지 않게 해요', 'routines'],
};
const ORDER: PermKey[] = ['notify', 'mic', 'speech', 'camera', 'overlay', 'battery'];
/** 앱이 묻지 못하고 설정에서만 켜는 것 */
const SETTINGS_ONLY: PermKey[] = ['overlay', 'battery'];

const inApp = () => typeof navigator !== 'undefined' && /AnseongKkakdugi\//.test(navigator.userAgent);

/** 기능을 쓰다가 권한이 막혔을 때: 앱이면 물어보거나 휴대폰 설정을 연다. 앱이 아니거나 오래된 앱이면 false */
export function askDevicePerm(name: PermKey): boolean {
  const w = typeof window === 'undefined' ? undefined : (window as W);
  if (!w?.kkPerm) return false;
  w.kkPerm('request', name);
  return true;
}

/** 앱이 알려 주는 권한 상태를 한 번 받는다. 앱이 아니거나 예전 앱 버전이면 null */
export function getDevicePerms(timeout = 1200): Promise<PermState['items'] | null> {
  const w = typeof window === 'undefined' ? undefined : (window as W);
  if (!w?.kkPerm) return Promise.resolve(null);
  return new Promise((done) => {
    const on = (e: Event) => {
      clearTimeout(t);
      off();
      done((e as CustomEvent<PermState>).detail?.items ?? null);
    };
    const off = () => window.removeEventListener('kk-perm', on);
    const t = setTimeout(() => {
      off();
      done(w.__kkPermLast?.items ?? null);
    }, timeout);
    window.addEventListener('kk-perm', on);
    w.kkPerm!('get');
  });
}

export function DevicePerms() {
  const [mounted, setMounted] = useState(false);
  const [st, setSt] = useState<PermState | null>(null);
  const [has, setHas] = useState(false);

  useEffect(() => {
    setMounted(true);
    const w = window as W;
    if (!w.kkPerm) return;
    setHas(true);
    if (w.__kkPermLast) setSt(w.__kkPermLast);
    const on = (e: Event) => setSt((e as CustomEvent<PermState>).detail);
    window.addEventListener('kk-perm', on);
    w.kkPerm('get');
    // 화면으로 돌아올 때도 다시 읽는다 (앱도 보내 주지만 한 번 더)
    const vis = () => document.visibilityState === 'visible' && w.kkPerm?.('get');
    document.addEventListener('visibilitychange', vis);
    return () => {
      window.removeEventListener('kk-perm', on);
      document.removeEventListener('visibilitychange', vis);
    };
  }, []);

  if (!mounted) return null;
  if (!inApp()) return <div className="sm mut">알림 · 마이크 같은 휴대폰 권한은 앱의 이 화면에서 켜고 끌 수 있어요.</div>;
  if (!has)
    return (
      <div className="sm mut">
        이 앱 버전은 여기서 권한을 설정할 수 없어요. 앱을 최신 버전으로 업데이트하거나, 휴대폰 설정 › 앱 › 안성깍두기에서 바꿔 주세요.
      </div>
    );
  if (!st) return <div className="sm mut">권한 상태를 확인하는 중…</div>;

  const keys = ORDER.filter((k) => st.items[k]);
  const off = keys.filter((k) => st.items[k] !== 'granted').length;
  const go = (k: PermKey, action: 'request' | 'settings') => (window as W).kkPerm?.(action, k);

  return (
    <div className="perm-list">
      {keys.map((k) => {
        const v = st.items[k]!;
        const [label, desc, icon] = META[k];
        const settingsOnly = v === 'denied' || SETTINGS_ONLY.includes(k);
        return (
          <div key={k} className="perm-row">
            <span className="perm-ic">
              <Icon name={icon} size={17} />
            </span>
            <div className="perm-tx">
              <b>{label}</b>
              <small className="mut">{desc}</small>
            </div>
            {v === 'granted' ? (
              <button className="perm-on" title="휴대폰 설정에서 바꾸기" onClick={() => go(k, 'settings')}>
                <Icon name="check" size={14} />
                켜짐
              </button>
            ) : (
              <button className="btn sm pri" onClick={() => go(k, 'request')}>
                {settingsOnly ? '설정에서 켜기' : '허용하기'}
              </button>
            )}
          </div>
        );
      })}
      <div className="xs mut perm-foot">
        {off
          ? '‘설정에서 켜기’를 누르면 휴대폰 설정의 이 앱 화면이 열려요. 켜고 돌아오면 여기에 바로 반영돼요.'
          : '모두 켜져 있어요. 끄려면 ‘켜짐’을 눌러 휴대폰 설정에서 바꿔요.'}
      </div>
    </div>
  );
}
