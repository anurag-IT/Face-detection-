'use client';

import { useState } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import type { WatchlistEntry } from '@/lib/supabase/types';

const PRIORITY_CLS: Record<WatchlistEntry['priority'], string> = {
  high: 'bg-signal-red/15 text-signal-red',
  medium: 'bg-signal-amber/15 text-signal-amber',
  low: 'bg-signal-cyan/15 text-signal-cyan',
};

export function WatchlistPanel({
  watchlist,
  onChanged,
}: {
  watchlist: WatchlistEntry[];
  onChanged: () => void;
}) {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function deleteEntry(entry: WatchlistEntry) {
    setDeletingId(entry.id);
    setError(null);
    const supabase = getSupabaseBrowser();
    try {
      // Face samples + detections cascade via FK. Clean up storage best-effort.
      const { data: files } = await supabase.storage
        .from('mugshots')
        .list(entry.id);
      if (files && files.length > 0) {
        await supabase.storage
          .from('mugshots')
          .remove(files.map((f) => `${entry.id}/${f.name}`));
      }
      const { error: delError } = await supabase
        .from('watchlist')
        .delete()
        .eq('id', entry.id);
      if (delError) throw delError;
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setDeletingId(null);
      setConfirmingId(null);
    }
  }

  return (
    <section className="panel p-5">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-[0.25em] text-signal-cyan">
        ▚ Active Watchlist ({watchlist.length})
      </h2>

      {error && (
        <p className="mb-3 rounded border border-signal-red/40 bg-signal-red/10 px-3 py-2 text-xs text-signal-red">
          {error}
        </p>
      )}

      {watchlist.length === 0 ? (
        <p className="text-xs text-console-muted">
          No subjects enrolled yet. Use the form above — operators will see
          matches as soon as the first subject is in.
        </p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {watchlist.map((w) => (
            <li
              key={w.id}
              className="flex gap-3 rounded-md border border-console-border bg-console-bg p-3"
            >
              {w.mug_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={w.mug_url}
                  alt={`Mug shot of ${w.name}`}
                  className="h-20 w-20 shrink-0 rounded object-cover border border-console-border"
                />
              ) : (
                <div className="h-20 w-20 shrink-0 rounded border border-console-border grid place-items-center text-console-muted text-xs">
                  N/A
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="truncate font-bold text-white">{w.name}</span>
                  <span className={`tag shrink-0 ${PRIORITY_CLS[w.priority]}`}>
                    {w.priority}
                  </span>
                </div>
                <dl className="mt-1 space-y-0.5 text-[11px] text-console-muted">
                  {w.crime && <dd className="truncate">⚖ {w.crime}</dd>}
                  {w.fir_number && <dd>FIR {w.fir_number}</dd>}
                  {w.last_known_location && (
                    <dd className="truncate">◎ {w.last_known_location}</dd>
                  )}
                  <dd>
                    {w.age ? `${w.age}y` : 'age n/a'} · {w.gender}
                  </dd>
                </dl>

                {confirmingId === w.id ? (
                  <div className="mt-2 flex gap-2">
                    <button
                      onClick={() => deleteEntry(w)}
                      disabled={deletingId === w.id}
                      className="btn-danger !px-3 !py-1 text-[10px]"
                    >
                      {deletingId === w.id ? 'Removing…' : 'Confirm Remove'}
                    </button>
                    <button
                      onClick={() => setConfirmingId(null)}
                      className="btn-ghost !px-3 !py-1 text-[10px]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmingId(w.id)}
                    className="mt-2 text-[10px] uppercase tracking-wider text-console-muted hover:text-signal-red"
                  >
                    Remove ✕
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
