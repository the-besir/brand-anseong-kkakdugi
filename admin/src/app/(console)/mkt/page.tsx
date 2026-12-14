'use client';

import { useCallback, useEffect, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { soon, type Store } from './common';
import { NaverTab } from './naver';
import { InstaTab, KakaoTab, ThreadsTab } from './sns';
import { ReplyTab } from './reply';
import { AcctTab } from './acct';
import { PostTab } from './post';
import { LinksTab } from './links';

/* 마케팅: 기존 본사앱 viewMkt 의 8개 탭. 마케팅 API 가 아직 없어 매장 목록만 실제 데이터이고 나머지는 빈 상태다. */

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
        <button className="btn sm" onClick={soon} title="엑셀(.xlsx)로 받기">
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
      {tab === 'insta' && <InstaTab rows={rows} />}
      {tab === 'threads' && <ThreadsTab rows={rows} onTab={setTab} />}
      {tab === 'post' && <PostTab rows={rows} onTab={setTab} />}
      {tab === 'reply' && <ReplyTab rows={rows} onTab={setTab} />}
      {tab === 'kakao' && <KakaoTab rows={rows} onTab={setTab} />}
      {tab === 'acct' && <AcctTab rows={rows} bulk={bulk} onBulk={setBulk} />}
      {tab === 'links' && <LinksTab rows={rows} />}
    </>
  );
}
