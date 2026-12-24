import { createBff } from '@the-besir/web/bff';

/** 직원(알바) 앱 server API 중계. 토큰은 kk_staff_* httpOnly 쿠키 (점주 쿠키 kk_owner 와 따로) */
export const { GET, POST, PUT, PATCH, DELETE } = createBff({
  cookie: 'kk_staff',
  loginPath: 'staff/auth/login',
  refreshPath: 'staff/auth/refresh',
  logoutPath: 'staff/auth/logout',
  prefix: 'staff/',
});
