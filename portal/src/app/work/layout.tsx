import type { Metadata } from 'next';

/** 직원(알바) 화면: 휴대폰 '홈 화면에 추가'로 점주 앱과 따로 '깍두기 근무' 앱처럼 깔린다 */
export const metadata: Metadata = {
  title: '안성깍두기 근무',
  manifest: '/manifest-work.json',
  appleWebApp: { capable: true, title: '깍두기 근무', statusBarStyle: 'default' },
};

export default function WorkLayout({ children }: { children: React.ReactNode }) {
  return children;
}
