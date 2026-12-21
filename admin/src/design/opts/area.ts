import type { OptDef } from '../options';

/**
 * 상권 분석 2차 시안 선택지. 이 파일은 상권 분석 화면 담당만 고친다.
 *  - 키는 'area_' 로 시작한다 (예: area_top). 주소 ?area_top=b 로 바로 열린다
 *  - at: 이 선택지가 보일 주소(pathname). tab: 이 탭들에서만 보인다(주소 ?tab= 값, 기본 탭은 '' 도 넣는다)
 *  - pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {
  area_layout: {
    label: '지도 탭 짜임',
    at: '/area',
    tab: ['', 'map'],
    pick: [
      ['a', 'A 옆 패널', '지도 오른쪽에 패널 한 칸'],
      ['b', 'B 떠 있는 패널', '지도를 넓게, 패널은 지도 위에'],
    ],
  },
  area_result: {
    label: '매출 조회 결과',
    at: '/area',
    tab: ['', 'map'],
    pick: [
      ['a', 'A 판정 먼저', '추정 월매출 큰 숫자 + 가까운 매장 판정'],
      ['b', 'B 주변 비교', '옆 건물들과 견준 막대를 맨 위에'],
    ],
  },
  area_list: {
    label: '상권 목록',
    at: '/area',
    tab: ['manage'],
    pick: [
      ['a', 'A 줄 목록', '한 줄에 모양 · 단계 · 넓이 · 가까운 매장'],
      ['b', 'B 단계 칸', '관심 → 후보 → 확정 → 영업지역 네 칸'],
    ],
  },
};
