import { createBff } from '@the-besir/web/bff';

// 오픈업 조회처럼 바깥 사이트를 여러 번 부르는 요청이 Vercel 기본 시간 제한에 끊기지 않게
export const maxDuration = 60;

/** server API 중계. 토큰은 kk_admin_* httpOnly 쿠키에 둔다(packages/web/src/bff.ts) */
export const { GET, POST, PUT, PATCH, DELETE } = createBff({
  cookie: 'kk_admin',
  loginPath: 'auth/login',
});
