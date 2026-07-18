'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import { getFaceApi, liveDetectorOptions, warmupDetector } from '@/lib/face/models';
import { useFaceModels } from '@/lib/face/use-models';
import { bestMatch, DEFAULT_THRESHOLD, type WatchlistCandidate } from '@/lib/face/match';
import { captureVideoFrame } from '@/lib/face/image';
import type { FaceSample, Priority, WatchlistEntry } from '@/lib/supabase/types';
import { MatchBulletin, type BulletinData } from './match-bulletin';

// Pause between detection passes, measured from the END of the previous pass so
// the phone's main thread always gets breathing room (this is what keeps the UI
// from lagging). Shorter when a face is on screen, longer while idle-scanning.
const ACTIVE_GAP_MS = 120;
const IDLE_GAP_MS = 350;
// Show a "no face" hint after this long without any detection.
const NO_FACE_HINT_MS = 4000;
// Same person can't re-fire an alert more often than this.
const REFIRE_MS = 6000;

type CameraState = 'idle' | 'starting' | 'on' | 'denied' | 'error';
type Facing = 'environment' | 'user';

interface PersonDetails {
  id: string;
  name: string;
  crime: string | null;
  fir_number: string | null;
  priority: Priority;
  mug_url: string | null;
}

interface LogEntry {
  id: string;
  name: string;
  confidence: number;
  at: Date;
  upload: 'pending' | 'ok' | 'failed';
}

function playAlertBeep(ctx: AudioContext) {
  // Two quick high-pitched pips.
  const now = ctx.currentTime;
  [0, 0.18].forEach((offset) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 1180;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.28, now + offset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.14);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + 0.16);
  });
}

function getGpsFix(timeoutMs = 6000): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 30000 }
    );
  });
}

export function Scanner({ operatorId }: { operatorId: string }) {
  const { status: modelStatus, retry: retryModels } = useFaceModels();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number>(0);
  const runningRef = useRef(false);
  const lastFaceAtRef = useRef(0);
  const lastFiredRef = useRef<Map<string, number>>(new Map());
  const thresholdRef = useRef(DEFAULT_THRESHOLD);
  const candidatesRef = useRef<WatchlistCandidate[]>([]);
  const peopleRef = useRef<Map<string, PersonDetails>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const facingRef = useRef<Facing>('environment');

  const [camera, setCamera] = useState<CameraState>('idle');
  const [facing, setFacing] = useState<Facing>('environment');
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [watchlistCount, setWatchlistCount] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [bulletin, setBulletin] = useState<BulletinData | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [noFaceHint, setNoFaceHint] = useState(false);

  thresholdRef.current = threshold;
  facingRef.current = facing;

  // ------------------------------------------------------------------ data
  const loadWatchlist = useCallback(async (): Promise<number> => {
    const supabase = getSupabaseBrowser();
    const [{ data: entries, error: wErr }, { data: samples, error: sErr }] =
      await Promise.all([
        supabase
          .from('watchlist')
          .select('id, name, crime, fir_number, priority, mug_url'),
        supabase.from('face_samples').select('watchlist_id, descriptor'),
      ]);
    if (wErr || sErr) {
      throw new Error((wErr ?? sErr)!.message);
    }

    const people = new Map<string, PersonDetails>();
    for (const e of (entries as WatchlistEntry[]) ?? []) {
      people.set(e.id, {
        id: e.id,
        name: e.name,
        crime: e.crime,
        fir_number: e.fir_number,
        priority: e.priority,
        mug_url: e.mug_url,
      });
    }

    const byPerson = new Map<string, number[][]>();
    for (const s of (samples as Pick<FaceSample, 'watchlist_id' | 'descriptor'>[]) ??
      []) {
      if (!people.has(s.watchlist_id)) continue;
      const list = byPerson.get(s.watchlist_id) ?? [];
      list.push(s.descriptor);
      byPerson.set(s.watchlist_id, list);
    }

    candidatesRef.current = Array.from(byPerson.entries()).map(
      ([watchlistId, descriptors]) => ({
        watchlistId,
        name: people.get(watchlistId)!.name,
        descriptors,
      })
    );
    peopleRef.current = people;
    setWatchlistCount(candidatesRef.current.length);
    return candidatesRef.current.length;
  }, []);

  // ------------------------------------------------------------------ match
  const handleMatch = useCallback(
    async (watchlistId: string, confidence: number) => {
      const person = peopleRef.current.get(watchlistId);
      const video = videoRef.current;
      if (!person || !video) return;

      const at = new Date();
      const logId = crypto.randomUUID();

      // Evidence frame (before anything async so it's the match moment).
      let frameBlob: Blob | null = null;
      let frameObjectUrl: string | null = null;
      try {
        frameBlob = await captureVideoFrame(video);
        frameObjectUrl = URL.createObjectURL(frameBlob);
      } catch {
        /* frame capture is best-effort */
      }

      if (audioCtxRef.current) playAlertBeep(audioCtxRef.current);

      // Show the bulletin instantly; the GPS fix fills in when it arrives so a
      // slow satellite lock never delays the alert.
      const bulletinBase: BulletinData = {
        name: person.name,
        crime: person.crime,
        firNumber: person.fir_number,
        priority: person.priority,
        mugUrl: person.mug_url,
        confidence,
        at,
        lat: null,
        lng: null,
        frameUrl: frameObjectUrl,
      };
      setBulletin(bulletinBase);
      setLog((prev) =>
        [
          { id: logId, name: person.name, confidence, at, upload: 'pending' as const },
          ...prev,
        ].slice(0, 30)
      );

      const gps = await getGpsFix();
      if (gps) {
        setBulletin((prev) =>
          prev && prev.at === at ? { ...prev, lat: gps.lat, lng: gps.lng } : prev
        );
      }

      // Persist: upload frame, then insert the detection row.
      try {
        const supabase = getSupabaseBrowser();
        let frameUrl: string | null = null;
        if (frameBlob) {
          const path = `${operatorId}/${at.getTime()}.jpg`;
          const { error: upErr } = await supabase.storage
            .from('frames')
            .upload(path, frameBlob, { contentType: 'image/jpeg' });
          if (!upErr) {
            frameUrl = supabase.storage.from('frames').getPublicUrl(path).data
              .publicUrl;
          }
        }
        const { error: insErr } = await supabase.from('detections').insert({
          watchlist_id: watchlistId,
          operator_id: operatorId,
          confidence,
          lat: gps?.lat ?? null,
          lng: gps?.lng ?? null,
          frame_url: frameUrl,
          camera_label:
            facingRef.current === 'environment' ? 'rear camera' : 'front camera',
          detected_at: at.toISOString(),
        });
        if (insErr) throw insErr;
        setLog((prev) =>
          prev.map((l) => (l.id === logId ? { ...l, upload: 'ok' } : l))
        );
      } catch {
        setLog((prev) =>
          prev.map((l) => (l.id === logId ? { ...l, upload: 'failed' } : l))
        );
      }
    },
    [operatorId]
  );

  // ------------------------------------------------------------------ loop
  /** One detection pass. Returns true when at least one face was in frame. */
  const detectFrame = useCallback(async (): Promise<boolean> => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.videoWidth === 0 || video.paused) return false;

    const faceapi = await getFaceApi();
    const opts = await liveDetectorOptions();

    // Stage 1 — cheap presence check (detector only). While nobody is in
    // frame this is all that runs, which keeps the phone cool and smooth.
    const boxesOnly = await faceapi.detectAllFaces(video, opts);

    // Canvas internal size mirrors the native video size so box coordinates
    // map 1:1; CSS stretches both identically.
    if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    if (boxesOnly.length === 0) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return false;
    }

    // Stage 2 — full recognition (landmarks + descriptors), only when needed.
    const results = await faceapi
      .detectAllFaces(video, opts)
      .withFaceLandmarks()
      .withFaceDescriptors();

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const now = performance.now();
    for (const r of results) {
      const match = bestMatch(
        r.descriptor,
        candidatesRef.current,
        thresholdRef.current
      );
      const { x, y, width, height } = r.detection.box;

      ctx.lineWidth = 3;
      ctx.strokeStyle = match ? '#ff2d3f' : '#22e0ff';
      ctx.strokeRect(x, y, width, height);

      const label = match
        ? `${match.name} ${(match.confidence * 100).toFixed(0)}%`
        : 'UNKNOWN';
      ctx.font = 'bold 16px monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = match ? 'rgba(255,45,63,0.85)' : 'rgba(34,224,255,0.75)';
      ctx.fillRect(x, Math.max(0, y - 24), tw + 12, 24);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, x + 6, Math.max(16, y - 6));

      if (match) {
        const last = lastFiredRef.current.get(match.watchlistId) ?? 0;
        if (now - last > REFIRE_MS) {
          lastFiredRef.current.set(match.watchlistId, now);
          // Fire and forget — don't stall the render loop on uploads/GPS.
          void handleMatch(match.watchlistId, match.confidence);
        }
      }
    }
    return results.length > 0;
  }, [handleMatch]);

  // Self-pacing loop: the gap is measured from the END of each pass, so
  // inference can never saturate the main thread back-to-back.
  const loop = useCallback(() => {
    if (!runningRef.current) return;
    detectFrame()
      .then((sawFace) => {
        const now = performance.now();
        if (sawFace) lastFaceAtRef.current = now;
        setNoFaceHint(now - lastFaceAtRef.current > NO_FACE_HINT_MS);
        return sawFace;
      })
      .catch(() => false)
      .then((sawFace) => {
        if (!runningRef.current) return;
        timerRef.current = window.setTimeout(
          loop,
          sawFace ? ACTIVE_GAP_MS : IDLE_GAP_MS
        );
      });
  }, [detectFrame]);

  // ---------------------------------------------------------------- camera
  const stopCamera = useCallback(() => {
    runningRef.current = false;
    window.clearTimeout(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const canvas = canvasRef.current;
    canvas?.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    setNoFaceHint(false);
    setCamera('idle');
  }, []);

  const startCamera = useCallback(
    async (facingMode: Facing) => {
      setMessage(null);
      setCamera('starting');

      if (!window.isSecureContext) {
        setCamera('error');
        setMessage(
          'Camera requires HTTPS. Open the Vercel URL (or localhost) instead of plain http.'
        );
        return;
      }

      try {
        const count = await loadWatchlist();
        if (count === 0) {
          setCamera('idle');
          setMessage(
            'Watchlist is empty — an admin must enroll at least one subject before scanning.'
          );
          return;
        }
      } catch (err) {
        setCamera('error');
        setMessage(
          `Could not load watchlist: ${err instanceof Error ? err.message : 'unknown error'}`
        );
        return;
      }

      // AudioContext must be created inside the user gesture.
      // (webkit prefix covers older iOS Safari)
      if (!audioCtxRef.current) {
        try {
          const AC =
            window.AudioContext ??
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext;
          audioCtxRef.current = new AC();
        } catch {
          /* no audio — non-fatal */
        }
      }
      audioCtxRef.current?.resume().catch(() => {});

      // Warm the GPS so the per-match fix resolves fast from cache.
      void getGpsFix(8000);
      // Compile TF.js GPU shaders before the first real frame.
      void warmupDetector();

      try {
        // 640x480 is plenty: the detector downscales to 320px anyway, and the
        // smaller stream keeps low-end phones smooth.
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode,
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
        streamRef.current = stream;
        const video = videoRef.current!;
        video.srcObject = stream;
        await video.play();

        setCamera('on');
        runningRef.current = true;
        lastFaceAtRef.current = performance.now();
        timerRef.current = window.setTimeout(loop, 50);
      } catch (err) {
        const denied =
          err instanceof DOMException &&
          (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
        setCamera(denied ? 'denied' : 'error');
        setMessage(
          denied
            ? 'Camera permission denied. Allow camera access in your browser settings, then try again.'
            : `Could not start camera: ${err instanceof Error ? err.message : 'unknown error'}`
        );
      }
    },
    [loadWatchlist, loop]
  );

  const flipCamera = useCallback(async () => {
    const next: Facing = facing === 'environment' ? 'user' : 'environment';
    setFacing(next);
    if (camera === 'on') {
      stopCamera();
      await startCamera(next);
    }
  }, [facing, camera, stopCamera, startCamera]);

  useEffect(() => stopCamera, [stopCamera]); // cleanup on unmount

  // ------------------------------------------------------------------ view
  return (
    <main className="mx-auto max-w-2xl px-4 py-5 space-y-4 pb-24">
      {/* Model / status strip */}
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
              <span>Recognition models failed to load.</span>
              <button
                onClick={retryModels}
                className="btn-ghost !px-3 !py-1 text-[10px]"
              >
                Retry
              </button>
            </>
          )}
        </div>
      )}

      {/* Camera stage */}
      <section className="panel overflow-hidden">
        <div className="relative bg-black">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={videoRef}
            playsInline
            muted
            className="block w-full max-h-[62dvh] object-contain"
          />
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

          {camera === 'on' && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <div className="h-1/3 w-full bg-gradient-to-b from-signal-cyan/10 to-transparent animate-scanline" />
            </div>
          )}

          {camera === 'on' && noFaceHint && (
            <p className="pointer-events-none absolute bottom-2 inset-x-0 text-center text-[11px] text-signal-amber bg-console-bg/70 py-1.5">
              No face in frame — move closer, hold steady, improve lighting
            </p>
          )}

          {camera !== 'on' && (
            <div className="absolute inset-0 grid place-items-center bg-console-bg/80">
              <p className="px-6 text-center text-xs text-console-muted">
                {camera === 'starting'
                  ? 'Starting camera…'
                  : 'Camera offline. Press START SCAN to begin live matching.'}
              </p>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2 border-t border-console-border p-3">
          {camera === 'on' ? (
            <button onClick={stopCamera} className="btn-danger flex-1">
              ■ Stop
            </button>
          ) : (
            <button
              onClick={() => startCamera(facing)}
              disabled={modelStatus !== 'ready' || camera === 'starting'}
              className="btn-primary flex-1"
            >
              {camera === 'starting' ? 'Starting…' : '▶ Start Scan'}
            </button>
          )}
          <button
            onClick={flipCamera}
            disabled={camera === 'starting'}
            className="btn-ghost"
            title="Flip camera"
          >
            ⟲ {facing === 'environment' ? 'Rear' : 'Front'}
          </button>
        </div>

        {/* Sensitivity */}
        <div className="border-t border-console-border p-3">
          <label
            htmlFor="threshold"
            className="field-label flex justify-between !mb-2"
          >
            <span>Match Sensitivity (distance threshold)</span>
            <span className="text-signal-cyan">{threshold.toFixed(2)}</span>
          </label>
          <input
            id="threshold"
            type="range"
            min={0.4}
            max={0.7}
            step={0.01}
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value))}
            className="w-full accent-[#22e0ff]"
          />
          <p className="mt-1 text-[10px] text-console-muted">
            Higher = more lenient (more matches, more false positives).
          </p>
        </div>
      </section>

      {message && (
        <div className="panel border-signal-amber/40 px-4 py-3 text-xs text-signal-amber">
          {message}
        </div>
      )}

      {watchlistCount != null && watchlistCount > 0 && (
        <p className="text-[11px] text-console-muted">
          Matching against {watchlistCount} enrolled subject
          {watchlistCount === 1 ? '' : 's'}.
        </p>
      )}

      {/* Local detection log */}
      <section className="panel p-4">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.25em] text-console-muted">
          Session Detection Log
        </h2>
        {log.length === 0 ? (
          <p className="text-xs text-console-muted/70">No detections this session.</p>
        ) : (
          <ul className="space-y-1.5">
            {log.map((l) => (
              <li
                key={l.id}
                className="flex items-center justify-between gap-2 rounded border border-signal-red/20 bg-signal-red/5 px-3 py-1.5 text-[11px]"
              >
                <span className="font-bold text-white truncate">{l.name}</span>
                <span className="text-signal-red shrink-0">
                  {(l.confidence * 100).toFixed(0)}%
                </span>
                <span className="text-console-muted shrink-0">
                  {l.at.toLocaleTimeString()}
                </span>
                <span
                  className={`tag shrink-0 ${
                    l.upload === 'ok'
                      ? 'bg-signal-green/15 text-signal-green'
                      : l.upload === 'pending'
                        ? 'bg-signal-cyan/15 text-signal-cyan'
                        : 'bg-signal-red/15 text-signal-red'
                  }`}
                >
                  {l.upload === 'ok'
                    ? 'reported'
                    : l.upload === 'pending'
                      ? 'sending'
                      : 'failed'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {bulletin && (
        <MatchBulletin data={bulletin} onDismiss={() => setBulletin(null)} />
      )}
    </main>
  );
}
