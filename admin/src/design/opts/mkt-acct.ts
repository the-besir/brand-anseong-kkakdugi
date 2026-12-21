import type { OptDef } from '../options';

/**
 * /mkt/acct 2차 시안 선택지. 이 파일은 이 화면 담당만 고친다.
 *  - 키는 'mkt_ac_' 로 시작한다. pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {
  mkt_ac_view: {
    label: '계정 목록 모양',
    at: '/mkt/acct',
    pick: [
      ['a', 'A 매장 × 채널 점', '매장 줄마다 네 채널 상태를 점 + 글자로. 손볼 매장만 거르기'],
      ['b', 'B 손볼 곳 먼저', '고칠 칸만 채널 · 상태별로 묶고 매장 이름을 누르면 바로 창. 잘 된 곳은 접어 둠'],
      ['c', 'C 채널별 칸', '채널 넷을 나란히. 칸마다 손볼 매장이 위, 연결된 곳은 접어 둠'],
    ],
  },
};
