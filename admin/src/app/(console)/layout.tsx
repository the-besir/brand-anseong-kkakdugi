import { MeProvider } from '@the-besir/web/client';
import { ConsultPanel } from '@/components/consult-panel';
import { Shell } from '@/components/shell';
import { TopHeader } from '@/components/top-header';
import { WakeLayer } from '@/components/wake';
import { VoicePlayer } from './_dash/voice';

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <MeProvider>
      <TopHeader />
      <Shell>{children}</Shell>
      <VoicePlayer />
      <ConsultPanel />
      <WakeLayer />
    </MeProvider>
  );
}
