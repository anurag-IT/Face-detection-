'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import type { Role } from '@/lib/supabase/types';

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState('');
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('operator');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const supabase = getSupabaseBrowser();
      // role/full_name/org land in raw_user_meta_data; the handle_new_user
      // trigger (supabase/schema.sql) creates the profiles row from them.
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { role, full_name: fullName, org },
        },
      });
      if (signUpError) {
        setError(signUpError.message);
        return;
      }
      if (!data.session) {
        // Email confirmation is enabled on the Supabase project.
        setNotice(
          'Account created. Check your email to confirm, then sign in. (For instant demo access, disable "Confirm email" in Supabase auth settings.)'
        );
        return;
      }
      router.replace(role === 'admin' ? '/admin' : '/scan');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="console-grid min-h-dvh flex flex-col items-center justify-center px-6 py-10">
      <h1 className="mb-1 text-3xl font-black tracking-[0.2em] text-white">
        SENTINEL
      </h1>
      <p className="mb-8 text-xs uppercase tracking-[0.3em] text-console-muted">
        New Credential
      </p>

      <form onSubmit={onSubmit} className="panel w-full max-w-sm p-6 space-y-4">
        {/* Role picker */}
        <div>
          <span className="field-label">Role</span>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['operator', 'Camera Operator', 'Runs live scans'],
                ['admin', 'Admin', 'Manages watchlist'],
              ] as const
            ).map(([value, label, hint]) => (
              <button
                key={value}
                type="button"
                onClick={() => setRole(value)}
                className={`rounded-md border px-3 py-3 text-left transition ${
                  role === value
                    ? 'border-signal-cyan bg-signal-cyan/10 text-signal-cyan'
                    : 'border-console-border text-console-muted hover:border-white/30'
                }`}
              >
                <span className="block text-sm font-bold">{label}</span>
                <span className="block text-[10px] opacity-70">{hint}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label htmlFor="fullName" className="field-label">
            Full Name
          </label>
          <input
            id="fullName"
            type="text"
            required
            autoComplete="name"
            className="field-input"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="org" className="field-label">
            Organization <span className="opacity-50">(optional)</span>
          </label>
          <input
            id="org"
            type="text"
            className="field-input"
            value={org}
            onChange={(e) => setOrg(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="email" className="field-label">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            className="field-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="password" className="field-label">
            Password
          </label>
          <input
            id="password"
            type="password"
            required
            minLength={6}
            autoComplete="new-password"
            className="field-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && (
          <p className="rounded border border-signal-red/40 bg-signal-red/10 px-3 py-2 text-xs text-signal-red">
            {error}
          </p>
        )}
        {notice && (
          <p className="rounded border border-signal-amber/40 bg-signal-amber/10 px-3 py-2 text-xs text-signal-amber">
            {notice}
          </p>
        )}

        <button type="submit" disabled={busy} className="btn-primary w-full">
          {busy ? 'Provisioning…' : 'Create Account'}
        </button>

        <p className="text-center text-xs text-console-muted">
          Have an account?{' '}
          <Link href="/login" className="text-signal-cyan hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </main>
  );
}
