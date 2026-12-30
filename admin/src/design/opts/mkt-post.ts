import type { OptDef } from '../options';

/**
 * /mkt/post 2차 시안 선택지. 이 파일은 이 화면 담당만 고친다.
 *  - 키는 'mkt_pst_' 로 시작한다. pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {
  mkt_pst_list: {
    label: '게시물 목록',
    at: '/mkt/post',
    pick: [
      ['a', 'A 대표 사진 줄', '줄마다 대표 사진 · 이름 · 진행 막대. 계정별 결과는 눌러서 펼쳐요'],
      ['b', 'B 사진 격자', '게시물을 사진 칸으로 모아 보기. 누르면 창에서 계정별 결과와 할 일을 봐요'],
    ],
  },
};
