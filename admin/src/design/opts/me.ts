import type { OptDef } from '../options';

/**
 * 내 설정 2차 시안 선택지. 이 파일은 내 설정 화면 담당만 고친다.
 *  - 키는 'me_' 로 시작한다 (예: me_top). 주소 ?me_top=b 로 바로 열린다
 *  - at: 이 선택지가 보일 주소(pathname). tab: 이 탭들에서만 보인다(주소 ?tab= 값, 기본 탭은 '' 도 넣는다)
 *  - pick 의 첫 번째가 골라 둔 시안(기본값)이다
 */
export const OPTS: Record<string, OptDef> = {};
