'use client';

import { useEffect, useState } from 'react';
import { SkTable, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { useSkin } from '@/design/skin';
import { MKT_PAGES, type Store } from '../common';
import { AcctTab } from '../acct';
import { AcctN } from '../v2/acct-n';
import { MktSkN } from '../v2/mkt-ui';
import { PostDraftAlert } from '../v2/post-new';
import { useRouter } from 'next/navigation';

/* 마케팅 > 계정 관리: 네이버 · 인스타 · 스레드 · 카카오 · 제때 계정과 공식 토큰 (예전 마케팅 '계정 · 로그인' 탭)
 * 2차 시안(?skin=n)은 v2/acct-n.tsx, 그 밖에는 기존 화면 */
export default function MktAcctPage() {
  const skin = useSkin();
  const router = useRouter();
  const [rows, setRows] = useState<Store[] | null>(null);
  const [bulk, setBulk] = useState(false);

  // ?bulk=1 이면 매장 계정 로그인 창을 연다 (기존 acctBulkGo)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get('bulk') === '1') setBulk(true);
    // 인스타 · 스레드 로그인(OAuth)에서 돌아옴: 결과를 알리고 주소에서 지운다
    const ok = q.get('meta_ok');
    const err = q.get('meta_error');
    if (ok || err) {
      const name = (ok ?? q.get('ch')) === 'th' ? '스레드' : '인스타';
      toast(
        ok
          ? (q.get('msg') ?? `${name}를 연결했어요`)
          : err === 'access_denied' || err === 'denied'
            ? `${name} 연결을 취소했어요`
            : `${name} 연결 실패: ${err}`,
        5000,
      );
      const u = new URL(window.location.href);
      ['meta_ok', 'meta_error', 'ch', 'msg'].forEach((k) => u.searchParams.delete(k));
      window.history.replaceState(null, '', u);
    }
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

  if (skin === 'n') return rows === null ? <MktSkN label="매장 목록을 불러오는 중" rows={8} /> : (
    <>
      {/* 게시글을 쓰다가 연결하러 왔으면 돌아갈 길을 보인다 */}
      <PostDraftAlert onGo={() => router.push(`${MKT_PAGES.post}?new=1`)} />
      <AcctN rows={rows} bulk={bulk} onBulk={onBulk} />
    </>
  );
  return rows === null ? <SkTable rows={8} cols={5} /> : <AcctTab rows={rows} bulk={bulk} onBulk={onBulk} />;
}
