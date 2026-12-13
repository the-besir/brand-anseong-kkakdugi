import { Shell } from '@/components/shell';
import { TopHeader } from '@/components/top-header';

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TopHeader />
      <Shell>{children}</Shell>
    </>
  );
}
