import { redirect } from 'next/navigation';
import { homeTab } from '@/lib/phase';

/** 기존 점주앱처럼 첫 화면은 발주 탭이다. 발주가 2차 기능으로 꺼져 있으면 공지 탭 */
export default function OwnerIndex() {
  redirect(`/${homeTab}`);
}
