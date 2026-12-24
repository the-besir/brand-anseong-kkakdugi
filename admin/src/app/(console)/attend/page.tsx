'use client';

import './attend-n.css';
import { TbTabs } from '@the-besir/ui';
import { useMe } from '@the-besir/web/client';
import { setUrlParam, useUrlParam } from '@/design/url-param';
import { LogN } from './log-n';
import { StaffN } from './staff-n';
import { PayN } from './pay-n';

/* =====================================================================
 * 출/퇴근 관리 (2026-12-24): 매장 알바 출퇴근을 직원 앱(점주 웹 /work)으로 찍고 본사가 본다.
 *  - 기록: 등록된 모든 매장 직원의 출퇴근 내역 · 고치기 · 직원 요청
 *  - 계정: 매장별 직원 계정(휴대폰 번호 + 고정 비밀번호) · 매장 출근 위치와 반경
 *  - 분석: 월급(기본급 · 주휴수당 · 가산 · 공제) · 매출 대비 인건비 · 확정하면 직영은 회계 비용(인건비)에
 * 서버: api/v1/attend/* (server/src/attend)
 * ===================================================================== */

const TABS = [
  ['log', '기록'],
  ['staff', '계정'],
  ['pay', '분석'],
] as const;
type Tab = (typeof TABS)[number][0];

export default function AttendPage() {
  const { me } = useMe();
  const raw = useUrlParam('tab');
  const tab: Tab = TABS.some((t) => t[0] === raw) ? (raw as Tab) : 'log';
  const canWrite = me?.access.attend === 'WRITE';
  return (
    <>
      <TbTabs label="출/퇴근 관리 보기" items={TABS} value={tab} onChange={(k) => setUrlParam('tab', k)} />
      {tab === 'log' ? <LogN canWrite={canWrite} /> : tab === 'staff' ? <StaffN canWrite={canWrite} /> : <PayN canWrite={canWrite} />}
    </>
  );
}
