import { redirect } from 'next/navigation';
import { getSupabaseServer } from './supabase/server';
import type { Profile, Role } from './supabase/types';

/**
 * Server-side guard for role-gated pages.
 * - Not signed in → /login
 * - Signed in with the wrong role → their own home
 * Returns the user's profile when access is allowed.
 */
export async function requireRole(role: Role): Promise<Profile> {
  const supabase = getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();

  if (!profile) {
    // Signup trigger hasn't run / profile missing — treat as unauthenticated.
    redirect('/login?error=profile');
  }

  if (profile.role !== role) {
    redirect(profile.role === 'admin' ? '/admin' : '/scan');
  }

  return profile;
}

/**
 * Guard for pages any signed-in user may open (e.g. /scan — admins can also
 * run the scanner to test solo). Redirects to /login when unauthenticated.
 */
export async function requireUser(): Promise<Profile> {
  const supabase = getSupabaseServer();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single<Profile>();

  if (!profile) redirect('/login?error=profile');
  return profile;
}

export function homeFor(role: Role): string {
  return role === 'admin' ? '/admin' : '/scan';
}
