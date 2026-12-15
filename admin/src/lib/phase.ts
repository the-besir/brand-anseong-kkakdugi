import { HQ_PHASE2, type HqMenuKey } from '@the-besir/shared';

/** 2차 기능(발주 · 물류, 전자계약, 회계 · 정산)을 켤지. Vercel 환경 변수 NEXT_PUBLIC_PHASE2=on 이면 보인다 */
export const PHASE2 = process.env.NEXT_PUBLIC_PHASE2 === 'on';
export const isPhase2 = (k: string) => (HQ_PHASE2 as readonly string[]).includes(k);
/** 지금 보여 줄 메뉴인지 */
export const menuOn = (k: HqMenuKey | string) => PHASE2 || !isPhase2(k);
