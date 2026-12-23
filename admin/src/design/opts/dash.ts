import type { OptDef } from '../options';

/**
 * 대시보드 2차 시안 선택지. 이 파일은 대시보드 화면 담당만 고친다.
 *  - 키는 'dash_' 로 시작한다 (예: dash_top). 주소 ?dash_top=b 로 바로 열린다
 *  - at: 이 선택지가 보일 주소(pathname). tab: 이 탭들에서만 보인다(주소 ?tab= 값, 기본 탭은 '' 도 넣는다)
 *  - pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
// 2026-12-19: 사용자가 '원본 구성 살리기'로 정해 윗부분 시안(dash_top)을 지웠다
// 2026-12-19: 인사이트 그래프 색(dash_pal)은 '주황 하나 + 회색, 리뷰 긍정만 green-500(--tb-success)'으로 정해 지웠다
// dash_ql (자주 가는 곳) 은 2026-12-19 B 숫자 카드로 정해 지웠다
// dash_mood 는 2026-12-19 C(Krea 쿨 그레이)로 정해 지웠다. 무드는 packages/ui/src/styles/tb-krea.css
// kr_onbtn(덩어리 위 버튼): 2026-12-19 '흰 버튼'으로 정했다. 그림자는 사용자가 조절기로 맞춘 0 2px 10px 2px · 4% 로 굳히고 조절기를 지웠다 (tb-krea.css --tb-shadow-btn)
//   → 2026-12-22 검정 버튼으로 바꿨다 (tb-krea.css --tb-onblock-btn)
export const OPTS: Record<string, OptDef> = {};
