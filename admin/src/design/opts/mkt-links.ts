import type { OptDef } from '../options';

/**
 * /mkt/links 2차 시안 선택지. 이 파일은 이 화면 담당만 고친다.
 *  - 키는 'mkt_ln_' 로 시작한다. pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {
  mkt_ln_list: {
    label: '매장 링크 목록 모양',
    at: '/mkt/links',
    pick: [
      ['a', 'A 매장 줄', '매장마다 한 줄 · 채널 다섯 개를 버튼으로 나란히'],
      ['b', 'B 채널 칸', '채널마다 한 칸 · 빈 매장이 칸 맨 위에'],
      ['c', 'C 매장 카드', '매장마다 회색 카드 · 채널을 위아래로'],
    ],
  },
};
