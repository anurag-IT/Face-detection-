import { redirect } from 'next/navigation';
import { getSupabaseServer } from '@/lib/supabase/server';
import { homeFor } from '@/lib/auth';
import type { Profile } from '@/lib/supabase/types';

export const dynamic = 'force-dynamic';

// Post-login dispatcher: sends the signed-in user to their role home.
export default async function RoleRouter() {
  const supabase = getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single<Pick<Profile, 'role'>>();

  redirect(homeFor(profile?.role ?? 'operator'));
}
