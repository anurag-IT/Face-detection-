import { requireRole } from '@/lib/auth';
import { TopBar } from '@/components/top-bar';
import { AdminDashboard } from '@/components/admin/admin-dashboard';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const profile = await requireRole('admin');

  return (
    <div className="min-h-dvh console-grid">
      <TopBar role="admin" name={profile.full_name} />
      <AdminDashboard />
    </div>
  );
}
