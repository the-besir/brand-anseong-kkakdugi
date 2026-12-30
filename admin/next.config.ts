import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  // 개발 서버의 왼쪽 아래 N 표시가 버튼을 가려서 끈다
  devIndicators: false,
  transpilePackages: ['@the-besir/ui', '@the-besir/web'],
  // 시안 검토 막대의 저장 주소(src/app/dev-review/route.dev.ts)는 개발 서버에서만 켠다. 운영 빌드에는 들어가지 않는다
  pageExtensions: process.env.NODE_ENV === 'production' ? ['tsx', 'ts'] : ['tsx', 'ts', 'dev.ts'],
};

export default nextConfig;
