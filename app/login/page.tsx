'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { getSupabaseBrowser } from '@/lib/supabase/client';

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(
    params.get('error') === 'profile'
      ? 'Your profile record is missing. Re-run the schema SQL, then sign up again.'
      : null
  );
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const supabase = getSupabaseBrowser();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (signInError) {
        setError(signInError.message);
        return;
      }
      // Send them to their role home (or the page they tried to reach).
      const next = params.get('next');
      router.replace(next && next.startsWith('/') ? next : '/route');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="panel w-full max-w-sm p-6 space-y-4">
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
          autoComplete="current-password"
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

      <button type="submit" disabled={busy} className="btn-primary w-full">
        {busy ? 'Authenticating…' : 'Sign In'}
      </button>

      <p className="text-center text-xs text-console-muted">
        No account?{' '}
        <Link href="/signup" className="text-signal-cyan hover:underline">
          Create one
        </Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="console-grid min-h-dvh flex flex-col items-center justify-center px-6">
      <h1 className="mb-1 text-3xl font-black tracking-[0.2em] text-white">
        SENTINEL
      </h1>
      <p className="mb-8 text-xs uppercase tracking-[0.3em] text-console-muted">
        Access Terminal
      </p>
      <Suspense>
        <LoginForm />
      </Suspense>
    </main>
  );
}
