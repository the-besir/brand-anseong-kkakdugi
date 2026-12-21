import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  transpilePackages: ['@the-besir/ui', '@the-besir/web'],
  // 시안 검토 막대의 저장 주소(src/app/dev-review/route.dev.ts)는 개발 서버에서만 켠다. 운영 빌드에는 들어가지 않는다
  pageExtensions: process.env.NODE_ENV === 'production' ? ['tsx', 'ts'] : ['tsx', 'ts', 'dev.ts'],
};

export default nextConfig;
