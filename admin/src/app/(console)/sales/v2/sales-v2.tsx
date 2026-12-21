'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon, TbTabs } from '@the-besir/ui';
import type { Skin } from '@/design/skin';
import './sales-krea.css';
import type { SalesData, SetSub, Sub } from '../sales-data';
import { SALES_TABS } from '../tabs';
import { MonthA } from './month';
import { MonthN } from './month-n';
import { DayN } from './day-n';
import { YearN } from './year-n';
import { RankN } from './rank-n';
import { HealthN } from './health-n';
import { MenuN } from './menu-n';
import { CustN } from './cust-n';
import { PosN } from './pos-n';

/**
 * 매출 화면 (리뉴얼 시안).
 *  - 페이지 탭(밑줄) 아래에 내용. 1차('a')는 표 위주, 2차('n')는 흐름 차트와 면 중심
 *  - 새로 만든 건 월매출 · 일매출 · 연매출 · 매출 순위 · 매장 진단 · 메뉴 판매 · 고객 분석 · POS 연동(월매출 말고는 2차만). 다른 탭은 기존 내용을 그대로 그린다
 */
export function SalesV2({
  skin,
  tab,
  go,
  data,
  sub,
  set,
  legacy,
  onExport,
}: {
  skin: Skin;
  tab: string;
  go: (k: string) => void;
  data: SalesData;
  sub: Sub;
  set: SetSub;
  /** 아직 새로 만들지 않은 탭의 기존 내용 */
  legacy: ReactNode;
  onExport: () => void;
}) {
  // Krea 무드: 2차 스킨에서만 (2026-12-19, 대시보드 다음 화면)
  // 페이지 탭은 밑줄 (sales_tabs 에서 B 선택, 2026-12-19)
  // 제목 줄 오른쪽 자리(틀이 만든 #top-acts)에 내보내기 버튼을 둔다
  const [acts, setActs] = useState<HTMLElement | null>(null);
  useEffect(() => setActs(document.getElementById('top-acts')), []);

  return (
    <>
      {acts
        ? createPortal(
            <button type="button" className="tb-btn" onClick={onExport}>
              <Icon name="download" size={16} />
              엑셀 다운로드
            </button>,
            acts,
          )
        : null}
      <TbTabs label="매출 보기" items={SALES_TABS} value={tab as (typeof SALES_TABS)[number][0]} onChange={go} />
      {tab === 'month' ? (
        skin === 'n' ? <MonthN data={data} sub={sub} set={set} /> : <MonthA data={data} sub={sub} set={set} />
      ) : tab === 'daily' && skin === 'n' ? (
        <DayN data={data} sub={sub} set={set} />
      ) : tab === 'year' && skin === 'n' ? (
        <YearN data={data} sub={sub} set={set} />
      ) : tab === 'rank' && skin === 'n' ? (
        <RankN data={data} sub={sub} set={set} />
      ) : tab === 'health' && skin === 'n' ? (
        <HealthN data={data} />
      ) : tab === 'menu' && skin === 'n' ? (
        <MenuN data={data} sub={sub} set={set} />
      ) : tab === 'cust' && skin === 'n' ? (
        <CustN sub={sub} set={set} />
      ) : tab === 'pos' && skin === 'n' ? (
        <PosN data={data} />
      ) : (
        <div className="tb-legacy">{legacy}</div>
      )}
    </>
  );
}
