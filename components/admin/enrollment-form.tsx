'use client';

import { useRef, useState } from 'react';
import { getSupabaseBrowser } from '@/lib/supabase/client';
import { describeSingleFace } from '@/lib/face/models';
import { fileToImage, downscaleToJpeg } from '@/lib/face/image';
import type { Gender, Priority } from '@/lib/supabase/types';

const MAX_PHOTOS = 5;
const MIN_PHOTOS = 2;

interface PhotoSlot {
  id: string;
  file: File;
  previewUrl: string;
  status: 'reading' | 'ok' | 'none' | 'multiple' | 'error';
  descriptor?: number[];
}

const STATUS_LABEL: Record<PhotoSlot['status'], { text: string; cls: string }> = {
  reading: { text: 'READING…', cls: 'bg-signal-cyan/15 text-signal-cyan' },
  ok: { text: 'FACE OK', cls: 'bg-signal-green/15 text-signal-green' },
  none: { text: 'NO FACE', cls: 'bg-signal-red/15 text-signal-red' },
  multiple: { text: 'MULTIPLE FACES', cls: 'bg-signal-amber/15 text-signal-amber' },
  error: { text: 'READ ERROR', cls: 'bg-signal-red/15 text-signal-red' },
};

export function EnrollmentForm({
  modelsReady,
  onEnrolled,
}: {
  modelsReady: boolean;
  onEnrolled: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const [crime, setCrime] = useState('');
  const [fir, setFir] = useState('');
  const [location, setLocation] = useState('');
  const [priority, setPriority] = useState<Priority>('medium');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState<Gender>('unknown');
  const [photos, setPhotos] = useState<PhotoSlot[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFilesSelected(list: FileList | null) {
    if (!list || list.length === 0) return;
    setError(null);
    setSuccess(null);

    const room = MAX_PHOTOS - photos.length;
    const files = Array.from(list).slice(0, room);
    if (files.length === 0) {
      setError(`Maximum ${MAX_PHOTOS} photos.`);
      return;
    }

    const slots: PhotoSlot[] = files.map((file) => ({
      id: crypto.randomUUID(),
      file,
      previewUrl: URL.createObjectURL(file),
      status: 'reading',
    }));
    setPhotos((prev) => [...prev, ...slots]);

    // Analyze sequentially — descriptor computation is CPU-heavy on mobile.
    for (const slot of slots) {
      try {
        const img = await fileToImage(slot.file);
        const result = await describeSingleFace(img);
        setPhotos((prev) =>
          prev.map((p) =>
            p.id === slot.id
              ? result.status === 'ok'
                ? { ...p, status: 'ok', descriptor: result.descriptor }
                : { ...p, status: result.status }
              : p
          )
        );
      } catch {
        setPhotos((prev) =>
          prev.map((p) => (p.id === slot.id ? { ...p, status: 'error' } : p))
        );
      }
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function removePhoto(id: string) {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  }

  function resetForm() {
    setName('');
    setCrime('');
    setFir('');
    setLocation('');
    setPriority('medium');
    setAge('');
    setGender('unknown');
    photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    setPhotos([]);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (photos.length < MIN_PHOTOS) {
      setError(`Add at least ${MIN_PHOTOS} photos (max ${MAX_PHOTOS}).`);
      return;
    }
    if (photos.some((p) => p.status === 'reading')) {
      setError('Wait for photo analysis to finish.');
      return;
    }
    const good = photos.filter((p) => p.status === 'ok' && p.descriptor);
    if (good.length === 0) {
      setError(
        'No usable face found in any photo. Use clear, front-facing photos of a single person.'
      );
      return;
    }

    setBusy(true);
    const supabase = getSupabaseBrowser();
    let watchlistId: string | null = null;
    try {
      // 1. Watchlist row
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Session expired — sign in again.');

      const { data: entry, error: insertError } = await supabase
        .from('watchlist')
        .insert({
          created_by: user.id,
          name: name.trim(),
          crime: crime.trim() || null,
          fir_number: fir.trim() || null,
          last_known_location: location.trim() || null,
          priority,
          age: age ? Number(age) : null,
          gender,
        })
        .select('id')
        .single();
      if (insertError) throw insertError;
      watchlistId = entry.id as string;

      // 2. Upload each good photo + insert its face_sample
      let mugUrl: string | null = null;
      for (let i = 0; i < good.length; i++) {
        const slot = good[i];
        const img = await fileToImage(slot.file);
        const jpeg = await downscaleToJpeg(img);
        const path = `${watchlistId}/${Date.now()}-${i}.jpg`;

        const { error: uploadError } = await supabase.storage
          .from('mugshots')
          .upload(path, jpeg, { contentType: 'image/jpeg' });
        if (uploadError) throw uploadError;

        const {
          data: { publicUrl },
        } = supabase.storage.from('mugshots').getPublicUrl(path);
        if (!mugUrl) mugUrl = publicUrl;

        const { error: sampleError } = await supabase.from('face_samples').insert({
          watchlist_id: watchlistId,
          image_url: publicUrl,
          descriptor: slot.descriptor,
        });
        if (sampleError) throw sampleError;
      }

      // 3. First good image becomes the mug shot
      const { error: mugError } = await supabase
        .from('watchlist')
        .update({ mug_url: mugUrl })
        .eq('id', watchlistId);
      if (mugError) throw mugError;

      setSuccess(
        `${name.trim()} enrolled with ${good.length} face sample${good.length > 1 ? 's' : ''}.`
      );
      resetForm();
      onEnrolled();
    } catch (err) {
      // Roll back the half-created entry so the watchlist stays clean.
      if (watchlistId) {
        await supabase.from('watchlist').delete().eq('id', watchlistId);
      }
      setError(err instanceof Error ? err.message : 'Enrollment failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel p-5">
      <h2 className="mb-4 text-sm font-bold uppercase tracking-[0.25em] text-signal-amber">
        ▚ Enroll Subject
      </h2>

      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="w-name" className="field-label">Name *</label>
            <input
              id="w-name"
              required
              className="field-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="w-crime" className="field-label">Crime / Charge</label>
            <input
              id="w-crime"
              className="field-input"
              value={crime}
              onChange={(e) => setCrime(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="w-fir" className="field-label">FIR Number</label>
            <input
              id="w-fir"
              className="field-input"
              value={fir}
              onChange={(e) => setFir(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="w-loc" className="field-label">Last Known Location</label>
            <input
              id="w-loc"
              className="field-input"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
            />
          </div>
          <div>
            <label htmlFor="w-priority" className="field-label">Priority</label>
            <select
              id="w-priority"
              className="field-input"
              value={priority}
              onChange={(e) => setPriority(e.target.value as Priority)}
            >
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="w-age" className="field-label">Age</label>
              <input
                id="w-age"
                type="number"
                min={1}
                max={120}
                className="field-input"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                // page scroll over a focused number input silently changes it
                onWheel={(e) => e.currentTarget.blur()}
              />
            </div>
            <div>
              <label htmlFor="w-gender" className="field-label">Gender</label>
              <select
                id="w-gender"
                className="field-input"
                value={gender}
                onChange={(e) => setGender(e.target.value as Gender)}
              >
                <option value="unknown">Unknown</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </div>
          </div>
        </div>

        {/* Photo uploader */}
        <div>
          <span className="field-label">
            Face Photos * ({MIN_PHOTOS}–{MAX_PHOTOS}, one face per photo)
          </span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            disabled={!modelsReady || photos.length >= MAX_PHOTOS}
            onChange={(e) => onFilesSelected(e.target.files)}
            className="block w-full text-xs text-console-muted
              file:mr-3 file:rounded-md file:border file:border-signal-cyan/40
              file:bg-signal-cyan/10 file:px-4 file:py-2 file:text-xs
              file:font-semibold file:uppercase file:text-signal-cyan
              file:cursor-pointer disabled:opacity-40"
          />
          {!modelsReady && (
            <p className="mt-1.5 text-[11px] text-signal-amber">
              Photo analysis unlocks once recognition models finish loading.
            </p>
          )}

          {photos.length > 0 && (
            <ul className="mt-3 grid grid-cols-3 sm:grid-cols-5 gap-3">
              {photos.map((p) => {
                const s = STATUS_LABEL[p.status];
                return (
                  <li key={p.id} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.previewUrl}
                      alt="enrollment preview"
                      className={`aspect-square w-full rounded-md object-cover border ${
                        p.status === 'ok'
                          ? 'border-signal-green/60'
                          : p.status === 'reading'
                            ? 'border-signal-cyan/40'
                            : 'border-signal-red/60'
                      }`}
                    />
                    <span
                      className={`tag absolute bottom-1 left-1 right-1 justify-center ${s.cls}`}
                    >
                      {s.text}
                    </span>
                    <button
                      type="button"
                      onClick={() => removePhoto(p.id)}
                      aria-label="Remove photo"
                      className="absolute -top-2 -right-2 h-6 w-6 rounded-full border border-console-border bg-console-bg text-xs text-console-muted hover:text-signal-red"
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {error && (
          <p className="rounded border border-signal-red/40 bg-signal-red/10 px-3 py-2 text-xs text-signal-red">
            {error}
          </p>
        )}
        {success && (
          <p className="rounded border border-signal-green/40 bg-signal-green/10 px-3 py-2 text-xs text-signal-green">
            ✓ {success}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !modelsReady}
          className="btn-danger w-full sm:w-auto"
        >
          {busy ? 'Enrolling…' : 'Enroll Into Watchlist'}
        </button>
      </form>
    </section>
  );
}
