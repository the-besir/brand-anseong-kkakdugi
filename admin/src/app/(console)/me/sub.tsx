'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@the-besir/ui';
import './me-m.css';

/** 마이페이지 하위 화면 틀: 제목 · ‹ 뒤로는 위 제목 줄(shell ME_SUBS)이 보여 준다 */
export function MeSub({ width = 640, children }: { title?: string; back?: string; backLabel?: string; width?: number; children: ReactNode }) {
  return (
    <div className="col my-sub" style={{ gap: 14, maxWidth: width }}>
      {children}
    </div>
  );
}

/** 마이페이지 목록 한 줄: 아이콘 · 이름 · 설명 · › */
export function MeRow({ href, icon, label, desc, onClick }: { href?: string; icon: Parameters<typeof Icon>[0]['name']; label: string; desc?: string; onClick?: () => void }) {
  const body = (
    <>
      <Icon name={icon} size={16} />
      <span className="grow col" style={{ gap: 1, minWidth: 0 }}>
        <span>{label}</span>
        {desc && <span className="xs mut">{desc}</span>}
      </span>
      <span className="mut">›</span>
    </>
  );
  return href ? (
    <Link className="profile-item" href={href} style={{ textDecoration: 'none' }}>
      {body}
    </Link>
  ) : (
    <button className="profile-item" onClick={onClick}>
      {body}
    </button>
  );
}
