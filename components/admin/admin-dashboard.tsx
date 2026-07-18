'use client';

import { useCallback, useEffect, useState } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import { useFaceModels } from '@/lib/face/use-models';
import type { WatchlistEntry } from '@/lib/supabase/types';
import { EnrollmentForm } from './enrollment-form';
import { WatchlistPanel } from './watchlist-panel';
import { DetectionsFeed } from './detections-feed';

export function AdminDashboard() {
  const { status: modelStatus, retry } = useFaceModels();
  const [watchlist, setWatchlist] = useState<WatchlistEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refreshWatchlist = useCallback(async () => {
    const supabase = getSupabaseBrowser();
    const { data, error } = await supabase
      .from('watchlist')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      setLoadError(error.message);
      return;
    }
    setLoadError(null);
    setWatchlist((data as WatchlistEntry[]) ?? []);
  }, []);

  useEffect(() => {
    refreshWatchlist();
  }, [refreshWatchlist]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 space-y-8 pb-16">
      {/* Model status strip */}
      {modelStatus !== 'ready' && (
        <div
          className={`panel px-4 py-3 text-xs flex items-center justify-between ${
            modelStatus === 'error'
              ? 'border-signal-red/40 text-signal-red'
              : 'border-signal-cyan/40 text-signal-cyan'
          }`}
        >
          {modelStatus === 'loading' ? (
            <span className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-signal-cyan animate-pulse" />
              Loading recognition models… (first visit can take ~30s while the
              engine downloads)
            </span>
          ) : (
            <>
              <span>
                Recognition models failed to load. Run{' '}
                <code className="text-white">npm run download-models</code> and
                redeploy.
              </span>
              <button onClick={retry} className="btn-ghost !px-3 !py-1 text-[10px]">
                Retry
              </button>
            </>
          )}
        </div>
      )}

      {loadError && (
        <div className="panel border-signal-red/40 px-4 py-3 text-xs text-signal-red">
          Failed to load watchlist: {loadError}
        </div>
      )}

      <EnrollmentForm
        modelsReady={modelStatus === 'ready'}
        onEnrolled={refreshWatchlist}
      />

      <WatchlistPanel watchlist={watchlist} onChanged={refreshWatchlist} />

      <DetectionsFeed />
    </main>
  );
}
