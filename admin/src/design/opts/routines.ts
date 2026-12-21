import type { OptDef } from '../options';

/**
 * 루틴 2차 시안 선택지. 이 파일은 루틴 화면 담당만 고친다.
 *  - 키는 'rt_' 로 시작한다 (예: rt_top). 주소 ?rt_top=b 로 바로 열린다
 *  - at: 이 선택지가 보일 주소(pathname). 루틴 화면은 탭이 없어서 tab 을 비워 둔다
 *  - pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {
  rt_top: {
    label: '루틴 윗부분 오른쪽',
    at: '/routines',
    pick: [
      ['a', 'A 확인할 루틴', '최근 실행이 실패 · 일부 실패한 루틴과 이유, 바로 다시 실행'],
      ['b', 'B 곧 도는 루틴', '다음 실행 시각이 가까운 순서로 여섯 개'],
    ],
  },
  rt_list: {
    label: '모든 루틴 묶기',
    at: '/routines',
    pick: [
      ['a', 'A 하는 일별', '매출 · 발주 / 리뷰 · SNS / 알림 · 리포트 / 수집기 · 정리로 묶는다'],
      ['b', 'B 상태순 한 목록', '묶지 않고 실패 → 일부 실패 → 실행 중 → 정상 → 꺼짐 순서'],
    ],
  },
  rt_log: {
    label: '실행 기록 모양',
    at: '/routines',
    pick: [
      ['a', 'A 날짜별', '오늘 · 어제 · 날짜마다 묶고 줄에는 시각만'],
      ['b', 'B 한 목록', '묶지 않고 날짜 · 시각을 줄마다'],
    ],
  },
};
