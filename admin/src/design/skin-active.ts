/**
 * 시안 기본값 · 개발 표시 (서버 · 클라이언트 둘 다 읽는다. 'use client' 없음)
 */
/** 고른 시안. 배포 화면(운영 빌드)은 이 시안으로 열린다.
 *  2026-12-20 사용자: 데모 사이트에 2차를 기본으로 (화면 검토 · 고를 것 · 시안 전환은 빼고 — 모두 DEV 에서만 보인다) */
export const ACTIVE: 'orig' | 'a' | 'n' = 'n';

// 시안 전환 · 화면 검토 · 고를 것 막대. 다 고른 뒤라 로컬에서도 숨긴다 (2026-12-31). 다시 보려면 NEXT_PUBLIC_SKIN_SWITCH=on 으로 켠다
export const DEV = process.env.NEXT_PUBLIC_SKIN_SWITCH === 'on';
