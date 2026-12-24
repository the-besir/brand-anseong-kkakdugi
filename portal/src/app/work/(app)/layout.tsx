import { StaffShell } from '@/components/staff-shell';
import { StaffProvider } from '@/lib/staff';
import '../work.css';

export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffProvider>
      <StaffShell>{children}</StaffShell>
    </StaffProvider>
  );
}
