'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@the-besir/web/client';

export interface OwnerNotice {
  id: string;
  type: 'GENERAL' | 'NEGOTIATION' | 'CONSENT';
  title: string;
  body: string;
  startsAt: string | null;
  endsAt: string | null;
  status: 'active' | 'closed';
  consentKind: 'ACCOUNT' | 'AD' | 'PROMO' | 'ETC' | null;
  result: string | null;
  createdAt: string;
  unread: boolean;
  ack: {
    readAt: string | null;
    opinion: string | null;
    opinionAt: string | null;
    agreedAt: string | null;
    disagreedAt: string | null;
    disagreeReason: string | null;
    signerName: string | null;
    signature: string | null;
  } | null;
}
export interface OwnerRequest {
  id: string;
  kind: string;
  body: string;
  status: 'open' | 'doing' | 'done';
  answer: string | null;
  answeredAt: string | null;
  createdAt: string;
}
export interface NoticeData {
  unread: number;
  notices: OwnerNotice[];
  requests: OwnerRequest[];
}

/** 공지 · 요청 탭이 같이 쓰는 데이터. 바뀌면 상단 탭 배지도 새로 고치게 알린다 */
export function useNoticeData() {
  const [data, setData] = useState<NoticeData | null>(null);
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try {
      const d = await api<NoticeData>('owner/notices');
      setData(d);
      setErr('');
      window.dispatchEvent(new CustomEvent('kk:unread', { detail: d.unread }));
    } catch (e) {
      setErr((e as Error).message);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  return { data, err, load };
}

/** 7/3 14:05 */
export const dtx = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const dlx = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');
