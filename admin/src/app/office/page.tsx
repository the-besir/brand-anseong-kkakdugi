import { MeProvider } from '@the-besir/web/client';
import { TopHeader } from '@/components/top-header';

/** AI 본사: 기존 AI 오피스 화면(public/office/index.html)을 헤더 아래에 꽉 차게 띄운다. */
export default function OfficePage() {
  return (
    <MeProvider>
      <TopHeader />
      <iframe className="office-frame" src="/office/index.html" title="안성깍두기 AI 본사" />
    </MeProvider>
  );
}
