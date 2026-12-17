'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { SkForm, SkTable, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { MktSkel, type Store } from './common';
import { ExportModal } from '../sales/export';
import { NaverTab } from './naver';
import { InstaTab, KakaoTab, ThreadsTab } from './sns';
import { ReplyTab } from './reply';
import { PostTab } from './post';
import { LinksTab } from './links';

/* 마케팅 > 분석(/mkt): 기존 본사앱 viewMkt 탭에서 계정 · 로그인만 뺀 7개. 네이버 리뷰 · 댓글 관리는 server mkt API, 게시물 · SNS 분석은 Meta 연동 후 */

const TABS = [
  ['naver', '네이버 플레이스 리뷰'],
  ['insta', '인스타 분석'],
  ['threads', '스레드 분석'],
  ['post', '전 매장 게시물'],
  ['reply', 'AI 댓글 관리'],
  ['kakao', '카카오톡'],
  ['links', '매장 링크'],
] as const;
type Tab = (typeof TABS)[number][0];
const isTab = (t: string | null): t is Tab => !!t && TABS.some(([k]) => k === t);
/** 계정 · 로그인은 하위 메뉴 '계정 관리'(/mkt/acct)로 옮겼다 */
const ACCT = '/mkt/acct';

export default function MktPage() {
  const router = useRouter();
  const [tab, setTabState] = useState<Tab>('naver');
  const [rows, setRows] = useState<Store[] | null>(null);
  const [xls, setXls] = useState(false);

  // ?tab= 으로 들어오면 그 탭부터. 예전 주소(?tab=acct, ?bulk=1)는 계정 관리로 보낸다
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('tab');
    if (t === 'acct' || q.get('bulk') === '1') return router.replace(q.get('bulk') === '1' ? `${ACCT}?bulk=1` : ACCT);
    if (isTab(t)) setTabState(t);
  }, [router]);
  const setTab = useCallback((t: string) => {
    if (t === 'acct') return router.push(ACCT);
    if (!isTab(t)) return;
    setTabState(t);
    const u = new URL(window.location.href);
    u.searchParams.set('tab', t);
    u.searchParams.delete('bulk');
    window.history.replaceState(null, '', u);
    window.scrollTo(0, 0);
  }, [router]);

  useEffect(() => {
    api<Store[]>('stores')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setRows([]); // 탭들은 null 을 빈 목록으로 다뤄서 같은 화면, 뼈대만 걷힌다
      });
  }, []);

  return (
    <>
      <div className="row xlsrow" style={{ justifyContent: 'flex-end', margin: '-4px 0 10px' }}>
        <button className="btn sm" title="리뷰 · 댓글을 엑셀(.xlsx)로 받기" onClick={() => setXls(true)}>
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
      {/* 매장 목록을 받기 전에는 탭 모양 뼈대 (계정 · 링크 탭은 표) */}
      {rows === null && (tab === 'links' ? <SkTable rows={8} cols={5} /> : tab === 'post' ? <SkForm fields={6} /> : <MktSkel />)}
      {rows !== null && tab === 'naver' && <NaverTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'insta' && <InstaTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'threads' && <ThreadsTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'post' && <PostTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'reply' && <ReplyTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'kakao' && <KakaoTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'links' && <LinksTab rows={rows} />}
      {xls && <ExportModal def="mkt" stores={rows ?? []} onClose={() => setXls(false)} />}
    </>
  );
}
