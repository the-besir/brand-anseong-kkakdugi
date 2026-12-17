import { HQ_PHASE2, type HqMenuKey } from '@the-besir/shared';

/**
 * 계약서 · 회계 관련 화면(대시보드 계약서 카드 · 로열티 알림, 브리핑 계약, 캘린더 로열티 납부일)을 보일지.
 * 2026-12-17 계약서 · 회계를 1차로 옮겨 HQ_PHASE2 가 비면 켜진다. Vercel NEXT_PUBLIC_PHASE2=on 이어도 켜진다
 */
export const PHASE2 = HQ_PHASE2.length === 0 || process.env.NEXT_PUBLIC_PHASE2 === 'on';
export const isPhase2 = (k: string) => (HQ_PHASE2 as readonly string[]).includes(k);
/** 지금 보여 줄 메뉴인지 */
export const menuOn = (k: HqMenuKey | string) => PHASE2 || !isPhase2(k);
