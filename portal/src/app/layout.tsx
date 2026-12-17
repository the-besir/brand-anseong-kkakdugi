import type { Metadata, Viewport } from 'next';
import { Toaster, themeInitScript } from '@the-besir/ui';
import '@the-besir/ui/styles/kk-owner.css';
import '@the-besir/ui/styles/kk-ext.css';
import '@the-besir/ui/styles/kk-skel.css';
import '@the-besir/ui/styles/kk-dark.css';
import '@the-besir/ui/styles/kk-owner-phone.css';

export const metadata: Metadata = {
  title: '안성깍두기 점주',
  manifest: '/manifest.json',
  icons: { icon: '/icon-192.png', apple: '/apple-touch-icon.png' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f6f5f3',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="op-body">
        {/* 웹에서도 휴대폰처럼: 폭 480px 한 단 (kk-owner-phone.css) */}
        <div className="op-frame">{children}</div>
        <Toaster />
      </body>
    </html>
  );
}
