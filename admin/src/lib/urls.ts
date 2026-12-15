/** 점주 포털 주소. 운영은 Vercel 환경 변수 NEXT_PUBLIC_PORTAL_URL (없으면 기존 점주앱 주소) */
export const PORTAL_URL = (process.env.NEXT_PUBLIC_PORTAL_URL || 'https://owner.anseongkkakdugi.com').replace(/\/+$/, '');

export function copyText(text: string, done: () => void) {
  void navigator.clipboard.writeText(text).then(done, () => window.prompt('복사해서 쓰세요', text));
}
