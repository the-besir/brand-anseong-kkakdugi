import type { Metadata, Viewport } from 'next';
import { Toaster } from '@the-besir/ui';
// 옛 부품(알림 종 · 모달 · 비밀번호 칸 · 뼈대 · 휴대폰 권한)이 아직 쓰는 기본 스타일
import '@the-besir/ui/styles/kk-owner.css';
import '@the-besir/ui/styles/kk-ext.css';
import '@the-besir/ui/styles/kk-skel.css';
import '@the-besir/ui/styles/kk-owner-phone.css';
// 2차 디자인 체계 (본사 웹과 같은 층: 원색 → 브랜드 칸 → 뜻 이름 → Krea 무드)
import '@the-besir/ui/styles/tb-tokens.css';
import '@the-besir/ui/styles/tb.css';
import '@the-besir/ui/styles/tb-krea.css';
import './owner-n.css';

export const metadata: Metadata = {
  title: '안성깍두기 점주',
  manifest: '/manifest.json',
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

/** 점주 앱은 2차(Krea 무드) 하나만 쓴다. 다크 모드는 2차 체계에 없어 뺐다 (2026-12-21). 옛 부품은 밝은 화면(data-theme=light)으로 고정 */
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" data-theme="light" data-tb="n" data-mood="krea" suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="op-body">
        {/* 웹에서도 휴대폰처럼: 폭 480 한 단 (owner-n.css .on-frame) */}
        {children}
        <Toaster />
      </body>
    </html>
  );
}
