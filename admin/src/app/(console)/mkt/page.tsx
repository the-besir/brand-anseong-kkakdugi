'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { MktSkel, MKT_PAGES, type Store } from './common';
import { ExportModal } from '../sales/export';
import { NaverTab } from './naver';
import { InstaTab, KakaoTab, ThreadsTab } from './sns';
import { useSkin } from '@/design/skin';
import { MktN } from './v2/mkt-n';

/* 마케팅 > 분석(/mkt): 기존 본사앱 viewMkt 탭 중 분석 탭(네이버 · 인스타 · 스레드 · 카카오톡). 계정 · 게시물 · 댓글 관리 · 매장 링크는 하위 메뉴로 나갔다. 네이버 리뷰 · 댓글 관리는 server mkt API, 게시물 · SNS 분석은 Meta 연동 후 */

const TABS = [
  ['naver', '네이버 플레이스 리뷰'],
  ['insta', '인스타 분석'],
  ['threads', '스레드 분석'],
  ['kakao', '카카오톡'],
] as const;
type Tab = (typeof TABS)[number][0];
const isTab = (t: string | null): t is Tab => !!t && TABS.some(([k]) => k === t);
/** 계정 · 로그인 · 게시물 · 댓글 관리 · 매장 링크는 하위 메뉴(MKT_PAGES)로 옮겼다 */
const ACCT = MKT_PAGES.acct;

/** 2차 시안(?skin=n)은 v2/mkt-n.tsx, 그 밖에는 기존 화면 */
export default function MktPage() {
  const skin = useSkin();
  return skin === 'n' ? <MktN /> : <MktLegacy />;
}

function MktLegacy() {
  const router = useRouter();
  const [tab, setTabState] = useState<Tab>('naver');
  const [rows, setRows] = useState<Store[] | null>(null);
  const [xls, setXls] = useState(false);

  // ?tab= 으로 들어오면 그 탭부터. 예전 주소(?tab=acct · post · reply · links, ?bulk=1)는 그 하위 메뉴로 보낸다
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('tab');
    if (q.get('bulk') === '1') return router.replace(`${ACCT}?bulk=1`);
    if (t && MKT_PAGES[t]) return router.replace(MKT_PAGES[t]);
    if (isTab(t)) setTabState(t);
  }, [router]);
  const setTab = useCallback((t: string) => {
    if (MKT_PAGES[t]) return router.push(MKT_PAGES[t]);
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
      {/* 매장 목록을 받기 전에는 탭 모양 뼈대 */}
      {rows === null && <MktSkel />}
      {rows !== null && tab === 'naver' && <NaverTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'insta' && <InstaTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'threads' && <ThreadsTab rows={rows} onTab={setTab} />}
      {rows !== null && tab === 'kakao' && <KakaoTab rows={rows} onTab={setTab} />}
      {xls && <ExportModal def="mkt" stores={rows ?? []} onClose={() => setXls(false)} />}
    </>
  );
}
