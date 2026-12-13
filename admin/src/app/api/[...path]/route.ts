import { createBff } from '@the-besir/web/bff';

/** server API 중계. 토큰은 kk_admin_* httpOnly 쿠키에 둔다(packages/web/src/bff.ts) */
export const { GET, POST, PUT, PATCH, DELETE } = createBff({
  cookie: 'kk_admin',
  loginPath: 'auth/login',
});
