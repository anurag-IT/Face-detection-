'use client';

import type { Priority } from '@/lib/supabase/types';

export interface BulletinData {
  name: string;
  crime: string | null;
  firNumber: string | null;
  priority: Priority;
  mugUrl: string | null;
  confidence: number;
  at: Date;
  lat: number | null;
  lng: number | null;
  frameUrl: string | null; // object URL of the captured frame
}

export function MatchBulletin({
  data,
  onDismiss,
}: {
  data: BulletinData;
  onDismiss: () => void;
}) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 p-3 sm:p-4">
      <div className="mx-auto max-w-lg rounded-lg border-2 border-signal-red bg-console-bg shadow-signal-red overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between bg-signal-red/20 px-4 py-2">
          <span className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.3em] text-signal-red">
            <span className="h-2.5 w-2.5 rounded-full bg-signal-red animate-pulse-alert" />
            Match — Wanted Bulletin
          </span>
          <button
            onClick={onDismiss}
            aria-label="Dismiss alert"
            className="text-signal-red/70 hover:text-signal-red text-lg leading-none"
          >
            ✕
          </button>
        </div>

        <div className="flex gap-3 p-4">
          {/* Mug + captured frame */}
          <div className="flex shrink-0 flex-col gap-2">
            {data.mugUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.mugUrl}
                alt={`Mug shot of ${data.name}`}
                className="h-24 w-24 rounded object-cover border border-signal-red/50"
              />
            ) : (
              <div className="h-24 w-24 rounded border border-signal-red/50 grid place-items-center text-xs text-console-muted">
                N/A
              </div>
            )}
            {data.frameUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.frameUrl}
                alt="captured frame"
                className="h-16 w-24 rounded object-cover border border-console-border opacity-90"
              />
            )}
          </div>

          {/* Details */}
          <div className="min-w-0 flex-1 text-xs text-console-muted">
            <div className="flex items-start justify-between gap-2">
              <span className="text-lg font-black leading-tight text-white">
                {data.name}
              </span>
              <span className="tag bg-signal-red text-white shrink-0">
                {(data.confidence * 100).toFixed(0)}%
              </span>
            </div>

            <dl className="mt-1.5 space-y-1">
              {data.crime && <dd className="text-signal-red">⚖ {data.crime}</dd>}
              {data.firNumber && <dd>FIR {data.firNumber}</dd>}
              <dd>
                Priority:{' '}
                <span
                  className={
                    data.priority === 'high'
                      ? 'text-signal-red font-bold'
                      : data.priority === 'medium'
                        ? 'text-signal-amber'
                        : 'text-signal-cyan'
                  }
                >
                  {data.priority.toUpperCase()}
                </span>
              </dd>
              <dd>{data.at.toLocaleString()}</dd>
              <dd>
                {data.lat != null && data.lng != null ? (
                  <a
                    href={`https://www.google.com/maps?q=${data.lat},${data.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-signal-cyan hover:underline"
                  >
                    ◎ {data.lat.toFixed(5)}, {data.lng.toFixed(5)} → map
                  </a>
                ) : (
                  <span className="opacity-60">◎ no GPS fix</span>
                )}
              </dd>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
