import type { Metadata, Viewport } from 'next';
import { Toaster, themeInitScript } from '@the-besir/ui';
import { ACTIVE, DEV } from '@/design/skin-active';
import '@the-besir/ui/styles/kk.css';
import '@the-besir/ui/styles/kk-ext.css';
import '@the-besir/ui/styles/kk-skel.css';
import '@the-besir/ui/styles/kk-dark.css';
import '@the-besir/ui/styles/tb-tokens.css';
import '@the-besir/ui/styles/tb.css';
import '@the-besir/ui/styles/tb-krea.css';

export const metadata: Metadata = {
  title: '안성깍두기 본사',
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
    <html
      lang="ko"
      suppressHydrationWarning
      // 배포 화면은 처음 그릴 때부터 2차 · Krea 무드로 (화면이 원본 모양으로 잠깐 깜빡이지 않게)
      {...(!DEV && ACTIVE === 'n' ? { 'data-tb': 'n', 'data-mood': 'krea' } : {})}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
