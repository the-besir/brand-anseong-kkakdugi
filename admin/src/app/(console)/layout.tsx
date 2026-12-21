import { MeProvider } from '@the-besir/web/client';
import { ConsultPanel } from '@/components/consult-panel';
import { Shell } from '@/components/shell-switch';
import { SkinSwitch } from '@/design/skin';
import { OptionPicker } from '@/design/options';
import { KreaMoodAll } from '@/design/mood';
import { NotePins } from '@/design/notes';
import { ReviewBar } from '@/design/review';
import { TopHeader } from '@/components/top-header';
import { WakeLayer } from '@/components/wake';
import { VoicePlayer } from './_dash/voice';
import './krea-pages.css';

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  return (
    <MeProvider>
      <TopHeader />
      <Shell>{children}</Shell>
      <VoicePlayer />
      <ConsultPanel />
      <WakeLayer />
      <KreaMoodAll />
      <OptionPicker />
      <NotePins />
      <ReviewBar />
      <SkinSwitch />
    </MeProvider>
  );
}
