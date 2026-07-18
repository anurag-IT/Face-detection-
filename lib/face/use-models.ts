'use client';

import { useCallback, useEffect, useState } from 'react';
import { loadModels } from './models';

export type ModelStatus = 'loading' | 'ready' | 'error';

/** Loads the face-api models once on mount; exposes status + retry. */
export function useFaceModels() {
  const [status, setStatus] = useState<ModelStatus>('loading');

  const load = useCallback(() => {
    setStatus('loading');
    loadModels()
      .then(() => setStatus('ready'))
      .catch(() => setStatus('error'));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return { status, retry: load };
}
