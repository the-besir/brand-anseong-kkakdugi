import type { OptDef } from '../options';

/**
 * 발주 2차 · 품목 관리 / 점주 포털 / 제때 연동 탭 선택지. 이 파일은 이 세 탭 담당만 고친다.
 *  - 키는 'logi_' 로 시작한다. pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {
  logi_prod: {
    label: '품목 목록 묶기',
    at: '/logi',
    tab: ['prod'],
    pick: [
      ['a', 'A 분류별', '쭈꾸미 · 육류 · 소스처럼 분류마다 묶고 머리 줄에 품목 수'],
      ['b', 'B 한 목록', '묶지 않고 구입강제 먼저 한 줄로'],
    ],
  },
};
