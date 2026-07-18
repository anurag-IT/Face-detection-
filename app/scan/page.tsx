import { requireUser } from '@/lib/auth';
import { TopBar } from '@/components/top-bar';
import { Scanner } from '@/components/scan/scanner';

export const dynamic = 'force-dynamic';

export default async function ScanPage() {
  // Operators live here; admins may also open it to test the loop solo.
  const profile = await requireUser();

  return (
    <div className="min-h-dvh console-grid">
      <TopBar role={profile.role} name={profile.full_name} />
      <Scanner operatorId={profile.id} />
    </div>
  );
}
