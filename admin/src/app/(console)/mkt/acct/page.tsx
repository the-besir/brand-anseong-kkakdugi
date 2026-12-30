'use client';

import { useEffect, useState } from 'react';
import { SkTable, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import { metaReturn, type Store } from '../common';
import { AcctTab } from '../acct';
import { MktSkN } from '../v2/mkt-ui';
import { useRouter } from 'next/navigation';

/* 마케팅 > 계정 관리: 네이버 · 인스타 · 스레드 · 카카오 · 제때 계정과 공식 토큰 (예전 마케팅 '계정 · 로그인' 탭)
 * 2차(?skin=n)는 마케팅 설정(/mkt/set?tab=acct), 그 밖에는 기존 화면 */
export default function MktAcctPage() {
  const skin = useSkin();
  const router = useRouter();
  const [rows, setRows] = useState<Store[] | null>(null);
  const [bulk, setBulk] = useState(false);

  // 2차는 마케팅 설정의 탭으로 옮겼다. 뒤에 붙은 값(로그인 결과 · bulk)도 그대로 넘긴다
  useEffect(() => {
    if (skin !== 'n') return;
    const q = new URLSearchParams(window.location.search);
    q.set('tab', 'acct');
    router.replace(`/mkt/set?${q}`);
  }, [skin, router]);

  // ?bulk=1 이면 매장 계정 로그인 창을 연다 (기존 acctBulkGo)
  useEffect(() => {
    if (skin === 'n') return;
    const q = new URLSearchParams(window.location.search);
    if (q.get('bulk') === '1') setBulk(true);
    metaReturn();
    api<Store[]>('stores')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setRows([]);
      });
  }, [skin]);

  const onBulk = (on: boolean) => {
    setBulk(on);
    if (!on) {
      const u = new URL(window.location.href);
      u.searchParams.delete('bulk');
      window.history.replaceState(null, '', u);
    }
  };

  if (skin === 'n') return <MktSkN label="계정 연결로 가는 중" rows={8} />;
  return rows === null ? <SkTable rows={8} cols={5} /> : <AcctTab rows={rows} bulk={bulk} onBulk={onBulk} />;
}
