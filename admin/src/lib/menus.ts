import { HQ_MENU_GROUPS, type HqMenuKey } from '@the-besir/shared';
import { menuOn } from '@/lib/phase';
import type { IconName } from '@the-besir/ui';

type Access = Record<string, 'NONE' | 'READ' | 'WRITE'>;

/** 이 계정이 볼 수 있는 메뉴인지: 지금 켜진 메뉴이고 권한이 없음이 아니다 */
export const canSeeMenu = (access: Access | undefined, k: HqMenuKey) =>
  menuOn(k) && (access?.[k] ?? 'NONE') !== 'NONE';

/** 사이드바 순서대로 처음 보이는 메뉴. 대시보드를 못 보는 계정의 첫 화면에 쓴다 */
export function firstMenu(access: Access | undefined): HqMenuKey | null {
  for (const g of HQ_MENU_GROUPS)
    for (const k of g.keys) if (canSeeMenu(access, k)) return k;
  return null;
}

export const menuHref = (k: HqMenuKey) => (k === 'dash' ? '/' : `/${k}`);

/** 메뉴 아이콘. 계정 메뉴(키 settings)는 톱니 대신 사람 아이콘 — 톱니는 개인 설정(/me)에 쓴다. 출/퇴근 관리는 시계 */
export const menuIcon = (k: HqMenuKey): IconName =>
  k === 'settings' ? 'users' : k === 'attend' ? 'clock' : k === 'aiuse' ? 'auto' : (k as IconName);
