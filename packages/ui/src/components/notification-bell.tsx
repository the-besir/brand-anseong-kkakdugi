'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './icon';

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body?: string | null;
  link?: string | null;
  readAt?: string | null;
  createdAt: string;
}

/** '방금' · '5분 전' · '3시간 전' · '12/15' */
function ago(iso: string) {
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}일 전`;
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/**
 * 헤더 알림 종. 안 읽은 수 배지, 누르면 최근 알림 목록(서버가 50개까지).
 * 알림을 누르면 읽음으로 바꾸고 그 화면으로 간다. 1분마다 · 창으로 돌아올 때 다시 읽는다.
 * 서버 호출과 화면 이동은 앱이 넘겨준다(admin · portal 공용).
 */
export function NotificationBell({
  load,
  markRead,
  go,
}: {
  load: () => Promise<NotificationItem[]>;
  /** ids 가 없으면 모두 읽음 */
  markRead: (ids?: string[]) => Promise<void>;
  /** 앱 안 주소('/…')로 이동 */
  go: (link: string) => void;
}) {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const refresh = useCallback(() => {
    load()
      .then(setItems)
      .catch(() => setItems((v) => v ?? []));
  }, [load]);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 60_000);
    const onFocus = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [refresh]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const unread = (items ?? []).filter((n) => !n.readAt).length;
  const now = new Date().toISOString();

  const pick = (n: NotificationItem) => {
    setOpen(false);
    if (!n.readAt) {
      setItems((L) => L?.map((x) => (x.id === n.id ? { ...x, readAt: now } : x)) ?? L);
      void markRead([n.id]).catch(() => {});
    }
    if (n.link && n.link.startsWith('/')) go(n.link);
  };

  const readAll = () => {
    setItems((L) => L?.map((x) => (x.readAt ? x : { ...x, readAt: now })) ?? L);
    void markRead().catch(() => {});
  };

  return (
    <div className="nbell" ref={ref}>
      <button
        className="avatar"
        aria-label={unread ? `알림 ${unread}개 안 읽음` : '알림'}
        aria-expanded={open}
        onClick={() => {
          if (!open) refresh();
          setOpen((v) => !v);
        }}
      >
        <Icon name="bell" size={18} />
        {unread > 0 && <span className="nbell-n">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="profile-pop" role="menu">
          <div className="nbell-hd">
            <b>알림</b>
            {unread > 0 && <button onClick={readAll}>모두 읽음</button>}
          </div>
          {items == null ? (
            <div className="nbell-empty">불러오는 중…</div>
          ) : items.length === 0 ? (
            <div className="nbell-empty">새 알림이 없어요</div>
          ) : (
            items.map((n) => (
              <button key={n.id} className={`nbell-it${n.readAt ? '' : ' new'}`} onClick={() => pick(n)}>
                <span className="dot" />
                <span className="tx">
                  <b>{n.title}</b>
                  {n.body && <small>{n.body}</small>}
                  <small>{ago(n.createdAt)}</small>
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
