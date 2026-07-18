'use client';

import { useEffect, useState } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import type { DetectionWithPerson } from '@/lib/supabase/types';

const FEED_LIMIT = 50;

const SELECT = `
  *,
  watchlist ( name, crime, fir_number, priority, mug_url )
`;

export function DetectionsFeed() {
  const [detections, setDetections] = useState<DetectionWithPerson[]>([]);
  const [live, setLive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = getSupabaseBrowser();
    let cancelled = false;

    async function loadInitial() {
      const { data, error: qError } = await supabase
        .from('detections')
        .select(SELECT)
        .order('detected_at', { ascending: false })
        .limit(FEED_LIMIT);
      if (cancelled) return;
      if (qError) {
        setError(qError.message);
        return;
      }
      setDetections((data as unknown as DetectionWithPerson[]) ?? []);
    }
    loadInitial();

    // Realtime: on INSERT, re-fetch the row with its watchlist join.
    const channel = supabase
      .channel('detections-feed')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'detections' },
        async (payload) => {
          const { data } = await supabase
            .from('detections')
            .select(SELECT)
            .eq('id', (payload.new as { id: string }).id)
            .single();
          if (!cancelled && data) {
            setDetections((prev) =>
              [data as unknown as DetectionWithPerson, ...prev].slice(0, FEED_LIMIT)
            );
          }
        }
      )
      .subscribe((status) => {
        if (!cancelled) setLive(status === 'SUBSCRIBED');
      });

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <section className="panel p-5">
      <h2 className="mb-4 flex items-center gap-2 text-sm font-bold uppercase tracking-[0.25em] text-signal-red">
        ▚ Detections Feed
        <span
          className={`tag ${
            live
              ? 'bg-signal-green/15 text-signal-green'
              : 'bg-console-border text-console-muted'
          }`}
        >
          {live ? '● live' : '○ connecting'}
        </span>
      </h2>

      {error && (
        <p className="mb-3 rounded border border-signal-red/40 bg-signal-red/10 px-3 py-2 text-xs text-signal-red">
          {error}
        </p>
      )}

      {detections.length === 0 ? (
        <p className="text-xs text-console-muted">
          No detections reported yet. When an operator gets a match on /scan it
          appears here instantly.
        </p>
      ) : (
        <ul className="space-y-2">
          {detections.map((d) => (
            <li
              key={d.id}
              className="flex gap-3 rounded-md border border-signal-red/25 bg-signal-red/5 p-3"
            >
              {d.frame_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={d.frame_url}
                  alt="captured frame"
                  className="h-16 w-16 shrink-0 rounded object-cover border border-console-border"
                />
              ) : d.watchlist?.mug_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={d.watchlist.mug_url}
                  alt="mug shot"
                  className="h-16 w-16 shrink-0 rounded object-cover border border-console-border"
                />
              ) : (
                <div className="h-16 w-16 shrink-0 rounded border border-console-border" />
              )}

              <div className="min-w-0 flex-1 text-[11px] text-console-muted">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm font-bold text-white">
                    {d.watchlist?.name ?? 'Unknown subject'}
                  </span>
                  <span className="tag bg-signal-red/15 text-signal-red shrink-0">
                    {(d.confidence * 100).toFixed(0)}%
                  </span>
                </div>
                <p>
                  {new Date(d.detected_at).toLocaleString()}
                  {d.camera_label ? ` · ${d.camera_label}` : ''}
                </p>
                {d.watchlist?.crime && (
                  <p className="truncate">⚖ {d.watchlist.crime}</p>
                )}
                {d.lat != null && d.lng != null ? (
                  <a
                    href={`https://www.google.com/maps?q=${d.lat},${d.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-signal-cyan hover:underline"
                  >
                    ◎ {d.lat.toFixed(5)}, {d.lng.toFixed(5)} → map
                  </a>
                ) : (
                  <p className="opacity-60">◎ no GPS fix</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
