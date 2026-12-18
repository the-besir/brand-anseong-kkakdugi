'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon } from '@the-besir/ui';

/** 마이페이지 하위 화면 맨 위: ‹ 뒤로 + 제목 */
export function MeSub({ title, back = '/me', backLabel = '마이페이지', width = 640, children }: { title: string; back?: string; backLabel?: string; width?: number; children: ReactNode }) {
  return (
    <div className="col" style={{ gap: 14, maxWidth: width }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Link className="btn sm ghost" href={back} aria-label={`${backLabel}로`}>
          ← {backLabel}
        </Link>
        <b style={{ fontSize: 18 }}>{title}</b>
      </div>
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
