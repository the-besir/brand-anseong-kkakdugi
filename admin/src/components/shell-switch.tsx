'use client';

import type { ReactNode } from 'react';
import { useSkin } from '@/design/skin';
import { Shell as ShellLegacy } from './shell';
import { ShellV2 } from './shell-v2';

/** 시안에 따라 틀을 고른다. 'orig'(그리고 좁은 화면)는 기존 틀 그대로 */
export function Shell({ children }: { children: ReactNode }) {
  const skin = useSkin();
  if (skin === 'orig') return <ShellLegacy>{children}</ShellLegacy>;
  return <ShellV2 skin={skin}>{children}</ShellV2>;
}
