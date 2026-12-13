import { redirect } from 'next/navigation';

/** 기존 점주앱처럼 첫 화면은 발주 탭이다. */
export default function OwnerIndex() {
  redirect('/order');
}
