'use client';

import { useEffect, useState } from 'react';
import { SkTable, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import type { Store } from '../common';
import { AcctTab } from '../acct';

/* 마케팅 > 계정 관리: 네이버 · 인스타 · 스레드 · 카카오 · 제때 계정과 공식 토큰 (예전 마케팅 '계정 · 로그인' 탭) */
export default function MktAcctPage() {
  const [rows, setRows] = useState<Store[] | null>(null);
  const [bulk, setBulk] = useState(false);

  // ?bulk=1 이면 매장 계정 로그인 창을 연다 (기존 acctBulkGo)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('bulk') === '1') setBulk(true);
    api<Store[]>('stores')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setRows([]);
      });
  }, []);

  const onBulk = (on: boolean) => {
    setBulk(on);
    if (!on) {
      const u = new URL(window.location.href);
      u.searchParams.delete('bulk');
      window.history.replaceState(null, '', u);
    }
  };

  return rows === null ? <SkTable rows={8} cols={5} /> : <AcctTab rows={rows} bulk={bulk} onBulk={onBulk} />;
}
