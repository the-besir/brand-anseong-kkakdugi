import { OWNER_PHASE2, OWNER_TABS, type OwnerTabKey } from '@the-besir/shared';

/** 2차 기능(발주 · 현황 · 정산 탭)을 켤지. Vercel 환경 변수 NEXT_PUBLIC_PHASE2=on 이면 보인다 */
export const PHASE2 = process.env.NEXT_PUBLIC_PHASE2 === 'on';
export const tabOn = (k: string) => PHASE2 || !(OWNER_PHASE2 as readonly string[]).includes(k);
export const ownerTabs = (Object.keys(OWNER_TABS) as OwnerTabKey[]).filter(tabOn);
/** 첫 화면 */
export const homeTab: OwnerTabKey = PHASE2 ? 'order' : 'notice';
