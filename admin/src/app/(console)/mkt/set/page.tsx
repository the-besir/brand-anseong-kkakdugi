'use client';

import { TbTabs } from '@the-besir/ui';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { MKT_PAGES, metaReturn, useMktStores } from '../common';
import { AcctN } from '../v2/acct-n';
import { LinksN } from '../v2/links-n';
import { MktSkN } from '../v2/mkt-ui';
import { ReplySetN } from '../v2/set-n';
import { PostDraftAlert } from '../v2/post-new';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

const TABS = [
  ['reply', '답글 · 게시글'],
  ['acct', '계정 연결'],
  ['links', '매장 링크'],
] as const;
type Tab = (typeof TABS)[number][0];

/* 마케팅 > 마케팅 설정: 흩어져 있던 답글 말투 · 자동 답글 · 자동 등록 · 해시태그 · 계정 · 링크를 한곳에 */
export default function MktSetPage() {
  const raw = useUrlParam('tab');
  const tab: Tab = TABS.some(([k]) => k === raw) ? (raw as Tab) : 'reply';
  const rows = useMktStores();
  const router = useRouter();
  const [bulk, setBulk] = useState(false);
  // 로그인하고 돌아온 결과를 알리고, ?bulk=1 이면 매장 계정 로그인 창을 연다
  useEffect(() => {
    metaReturn();
    if (new URLSearchParams(window.location.search).get('bulk') === '1') setBulk(true);
  }, []);
  const onBulk = (on: boolean) => {
    setBulk(on);
    if (on) return;
    const u = new URL(window.location.href);
    u.searchParams.delete('bulk');
    window.history.replaceState(window.history.state, '', u);
  };
  return (
    <div className="tb-stack">
      <TbTabs label="마케팅 설정" items={TABS} value={tab} onChange={(k) => setUrlParam('tab', k)} />
      {rows === null ? (
        <MktSkN label="불러오는 중" rows={8} />
      ) : tab === 'acct' ? (
        <>
          {/* 게시글을 쓰다가 연결하러 왔으면 돌아갈 길을 보인다 */}
          <PostDraftAlert last onGo={() => router.push(`${MKT_PAGES.post}?new=1`)} />
          <AcctN rows={rows} bulk={bulk} onBulk={onBulk} />
        </>
      ) : tab === 'links' ? (
        <LinksN rows={rows} />
      ) : (
        <ReplySetN rows={rows} />
      )}
    </div>
  );
}
