/**
 * 시안 기본값 · 개발 표시 (서버 · 클라이언트 둘 다 읽는다. 'use client' 없음)
 */
/** 고른 시안. 배포 화면(운영 빌드)은 이 시안으로 열린다.
 *  2026-12-20 사용자: 데모 사이트에 2차를 기본으로 (화면 검토 · 고를 것 · 시안 전환은 빼고 — 모두 DEV 에서만 보인다) */
export const ACTIVE: 'orig' | 'a' | 'n' = 'n';

// 개발 모드이거나, 시안 검토용으로 만든 빌드(SKIN_SWITCH=1)일 때만 시안 전환 · 화면 검토 · 고를 것이 보인다
export const DEV = process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_SKIN_SWITCH === 'on';
