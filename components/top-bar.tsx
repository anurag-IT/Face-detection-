'use client';

import { useRouter } from 'next/navigation';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import type { Role } from '@/lib/supabase/types';

export function TopBar({
  role,
  name,
}: {
  role: Role;
  name: string | null;
}) {
  const router = useRouter();

  async function signOut() {
    const supabase = getSupabaseBrowser();
    await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b border-console-border bg-console-bg/90 backdrop-blur px-4 py-3 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span className="text-lg font-black tracking-[0.2em] text-white">
          SENTINEL
        </span>
        <span
          className={`tag ${
            role === 'admin'
              ? 'bg-signal-amber/15 text-signal-amber'
              : 'bg-signal-cyan/15 text-signal-cyan'
          }`}
        >
          {role}
        </span>
      </div>
      <div className="flex items-center gap-3">
        {name && (
          <span className="hidden sm:block text-xs text-console-muted truncate max-w-[140px]">
            {name}
          </span>
        )}
        <button onClick={signOut} className="btn-ghost !px-3 !py-1.5 text-xs">
          Sign Out
        </button>
      </div>
    </header>
  );
}
