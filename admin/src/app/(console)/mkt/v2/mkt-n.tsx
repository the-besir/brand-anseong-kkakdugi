'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { Icon, TbTabs, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { ExportModal } from '../../sales/export';
import { MKT_PAGES, type Store } from '../common';
import { MktSkN } from './mkt-ui';
import { NaverN } from './naver-n';
import { SnsN } from './sns-n';
import { KakaoN } from './kakao-n';

/**
 * 마케팅 > 분석 (/mkt) 2차.
 *  - 탭은 주소 ?tab= 를 바로 읽는다 (링크로 연 탭이 덮이지 않게, 읽기 전에 주소를 고치지 않는다)
 *  - 예전 주소(?tab=acct · post · reply · links, ?bulk=1)는 하위 메뉴로 보낸다 (기존과 같다)
 *  - 엑셀 다운로드는 제목 줄 오른쪽(#top-acts). 창은 매출 화면과 같은 기존 내보내기 창
 */
export const MKT_TABS = [
  ['naver', '네이버 플레이스 리뷰'],
  ['insta', '인스타 분석'],
  ['threads', '스레드 분석'],
  ['kakao', '카카오톡'],
] as const;
export type MktTab = (typeof MKT_TABS)[number][0];
const isTab = (t: string | null): t is MktTab => !!t && MKT_TABS.some(([k]) => k === t);

export function MktN() {
  const router = useRouter();
  const raw = useUrlParam('tab');
  const tab: MktTab = isTab(raw) ? raw : 'naver';
  const [rows, setRows] = useState<Store[] | null>(null);
  const [xls, setXls] = useState(false);
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  // 예전 주소는 하위 메뉴로
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get('tab');
    if (q.get('bulk') === '1') return router.replace(`${MKT_PAGES.acct}?bulk=1`);
    if (t && MKT_PAGES[t]) return router.replace(MKT_PAGES[t]);
  }, [router]);

  useEffect(() => {
    api<Store[]>('stores')
      .then(setRows)
      .catch((e: Error) => {
        toast(e.message);
        setRows([]);
      });
  }, []);

  /** 탭 바꾸기 · 하위 메뉴로 가기 (답글 관리 · 계정 · 매장 링크) */
  const go = useCallback(
    (k: string) => {
      if (MKT_PAGES[k]) return router.push(MKT_PAGES[k]);
      if (!isTab(k)) return;
      setUrlParam('tab', k);
      window.scrollTo(0, 0);
    },
    [router],
  );

  return (
    <>
      {acts
        ? createPortal(
            <button type="button" className="tb-btn" title="리뷰 · 댓글을 엑셀(.xlsx)로 받기" onClick={() => setXls(true)}>
              <Icon name="download" size={16} />
              엑셀 다운로드
            </button>,
            acts,
          )
        : null}
      <TbTabs label="마케팅 분석 보기" items={MKT_TABS} value={tab} onChange={go} />
      {rows === null ? (
        <MktSkN label="매장 목록을 불러오는 중" />
      ) : tab === 'naver' ? (
        <NaverN rows={rows} go={go} />
      ) : tab === 'insta' ? (
        <SnsN key="instagram" platform="instagram" rows={rows} go={go} />
      ) : tab === 'threads' ? (
        <SnsN key="threads" platform="threads" rows={rows} go={go} />
      ) : (
        <KakaoN rows={rows} go={go} />
      )}
      {xls && <ExportModal def="mkt" stores={rows ?? []} onClose={() => setXls(false)} />}
    </>
  );
}
