'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { type InboxItem, type Store } from './common';
import { downloadCsv } from '@/lib/download';
import { NaverTab } from './naver';
import { InstaTab, KakaoTab, ThreadsTab } from './sns';
import { ReplyTab } from './reply';
import { AcctTab } from './acct';
import { PostTab } from './post';
import { LinksTab } from './links';

/* 마케팅: 기존 본사앱 viewMkt 의 8개 탭. 네이버 리뷰 · 댓글 관리는 server mkt API, 게시물 · SNS 분석은 Meta 연동 후 */

const TABS = [
  ['naver', '네이버 플레이스 리뷰'],
  ['insta', '인스타 분석'],
  ['threads', '스레드 분석'],
  ['post', '전 매장 게시물'],
  ['reply', 'AI 댓글 관리'],
  ['kakao', '카카오톡'],
  ['acct', '계정 · 로그인'],
  ['links', '매장 링크'],
] as const;
type Tab = (typeof TABS)[number][0];
const isTab = (t: string | null): t is Tab => !!t && TABS.some(([k]) => k === t);

export default function MktPage() {
  const [tab, setTabState] = useState<Tab>('naver');
  const [bulk, setBulk] = useState(false);
  const [rows, setRows] = useState<Store[] | null>(null);

  // ?tab= 으로 들어오면 그 탭부터 (?bulk=1 이면 매장 계정 로그인 창을 연다: 기존 acctBulkGo)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('tab');
    if (isTab(t)) setTabState(t);
    if (q.get('bulk') === '1') {
      setTabState('acct');
      setBulk(true);
    }
  }, []);
  const setTab = useCallback((t: string) => {
    if (!isTab(t)) return;
    setTabState(t);
    const u = new URL(window.location.href);
    u.searchParams.set('tab', t);
    u.searchParams.delete('bulk');
    window.history.replaceState(null, '', u);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    api<Store[]>('stores')
      .then(setRows)
      .catch((e: Error) => toast(e.message));
  }, []);

  return (
    <>
      <div className="row xlsrow" style={{ justifyContent: 'flex-end', margin: '-4px 0 10px' }}>
        <button
          className="btn sm"
          title="리뷰 · 댓글을 엑셀(CSV)로 받기"
          onClick={() =>
            api<InboxItem[]>('mkt/inbox?ch=all&f=all&limit=500')
              .then((L) => {
                const nm = (id: string | null) => rows?.find((s) => s.id === id)?.name ?? '';
                downloadCsv(
                  `리뷰_댓글_${new Date().toISOString().slice(0, 10)}`,
                  ['채널', '매장', '작성일', '작성자', '별점', '본문', '긍정/부정', '답글 상태', '답글'],
                  L.map((x) => [x.ch === 'nv' ? '네이버' : x.ch === 'ig' ? '인스타' : '스레드', nm(x.storeId), x.at?.slice(0, 10) ?? '', x.author ?? '', x.rating ?? '', x.body, x.sent === 'pos' ? '긍정' : x.sent === 'neg' ? '부정' : '중립', x.replyStatus, x.replyBody ?? '']),
                );
              })
              .catch((e: Error) => toast(e.message))
          }
        >
          ⬇ 엑셀 다운로드
        </button>
      </div>
      <div className="tabs">
        {TABS.map(([k, l]) => (
          <button key={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'naver' && <NaverTab rows={rows} onTab={setTab} />}
      {tab === 'insta' && <InstaTab rows={rows} onTab={setTab} />}
      {tab === 'threads' && <ThreadsTab rows={rows} onTab={setTab} />}
      {tab === 'post' && <PostTab rows={rows} onTab={setTab} />}
      {tab === 'reply' && <ReplyTab rows={rows} onTab={setTab} />}
      {tab === 'kakao' && <KakaoTab rows={rows} onTab={setTab} />}
      {tab === 'acct' && <AcctTab rows={rows} bulk={bulk} onBulk={setBulk} />}
      {tab === 'links' && <LinksTab rows={rows} />}
    </>
  );
}
