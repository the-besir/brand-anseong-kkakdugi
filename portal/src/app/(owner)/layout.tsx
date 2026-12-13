import { MeProvider } from '@the-besir/web/client';
import { OwnerShell } from '@/components/owner-shell';

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return (
    <MeProvider>
      <OwnerShell>{children}</OwnerShell>
    </MeProvider>
  );
}
