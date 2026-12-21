'use client';

import { useEffect } from 'react';
import { useSkin } from './skin';
import { useOption } from './options';

/**
 * Krea 무드 켜기 (2026-12-19, 쿨 그레이 · 옅은 선 없음 · 덩어리 면 세 단계 · 흰 버튼).
 * 공용 규칙은 packages/ui/src/styles/tb-krea.css.
 * 2026-12-19 사용자 요청으로 2차 시안의 모든 화면에 켠다 (콘솔 틀에서 한 번만 부른다).
 */
export function useKreaMood(on = true) {
  useEffect(() => {
    if (!on) return;
    const el = document.documentElement;
    el.setAttribute('data-mood', 'krea');
    return () => el.removeAttribute('data-mood');
  }, [on]);
}

/** 콘솔 틀에 두는 스위치: 2차 시안일 때 모든 화면에 Krea 무드 */
export function KreaMoodAll() {
  const skin = useSkin();
  useKreaMood(skin === 'n');
  // 아래 덩어리 그릇 선택지 (opts/krea.ts): <html data-kface> 로 화면 전체에 건다
  const face = useOption('krea_face');
  useEffect(() => {
    if (skin !== 'n') return;
    const el = document.documentElement;
    el.setAttribute('data-kface', face);
    return () => el.removeAttribute('data-kface');
  }, [skin, face]);
  // 왼쪽 메뉴 판 선택지 (opts/krea.ts krea_side): <html data-kside>
  const side = useOption('krea_side');
  useEffect(() => {
    if (skin !== 'n') return;
    const el = document.documentElement;
    el.setAttribute('data-kside', side);
    return () => el.removeAttribute('data-kside');
  }, [skin, side]);
  // 오른쪽 위 버튼 · 알림 선택지 (opts/krea.ts krea_top): <html data-ktop>
  const top = useOption('krea_top');
  useEffect(() => {
    if (skin !== 'n') return;
    const el = document.documentElement;
    el.setAttribute('data-ktop', top);
    return () => el.removeAttribute('data-ktop');
  }, [skin, top]);
  return null;
}
