'use client';

// Browser-only face-api wrapper. All entry points dynamic-import the library so
// nothing touches TensorFlow.js during SSR. Models are served from /public/models
// (populated by `npm run download-models`).

import type * as FaceApi from '@vladmandic/face-api';

const MODEL_URL = '/models';

let faceApiPromise: Promise<typeof FaceApi> | null = null;
let loadPromise: Promise<void> | null = null;
let loaded = false;

export type FaceApiModule = typeof FaceApi;

/** Lazily import the face-api module (client-side only). */
export async function getFaceApi(): Promise<FaceApiModule> {
  if (typeof window === 'undefined') {
    throw new Error('face-api can only run in the browser');
  }
  if (!faceApiPromise) {
    faceApiPromise = import('@vladmandic/face-api');
  }
  return faceApiPromise;
}

/** Load the 3 nets SENTINEL needs. Idempotent; safe to call from many places. */
export async function loadModels(): Promise<void> {
  if (loaded) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const faceapi = await getFaceApi();
    // Fail loud instead of hanging forever if a model fetch stalls
    // (slow network, missing /public/models files, etc.).
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('model load timed out')), 90_000)
    );
    await Promise.race([
      Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
      ]),
      timeout,
    ]);
    loaded = true;
  })();

  try {
    await loadPromise;
  } catch (err) {
    // allow a later retry
    loadPromise = null;
    throw err;
  }
}

export function modelsReady(): boolean {
  return loaded;
}

let enrollOpts: InstanceType<FaceApiModule['TinyFaceDetectorOptions']> | null = null;
let liveOpts: InstanceType<FaceApiModule['TinyFaceDetectorOptions']> | null = null;

/** Detector options tuned for still enrollment photos (accuracy over speed). */
export async function enrollmentDetectorOptions() {
  const faceapi = await getFaceApi();
  enrollOpts ??= new faceapi.TinyFaceDetectorOptions({
    inputSize: 416,
    scoreThreshold: 0.5,
  });
  return enrollOpts;
}

/**
 * Detector options tuned for the live mobile camera loop. Lower score threshold
 * than enrollment so far/small faces on the rear camera still get picked up —
 * the recognition distance threshold is what protects against false alerts.
 */
export async function liveDetectorOptions() {
  const faceapi = await getFaceApi();
  liveOpts ??= new faceapi.TinyFaceDetectorOptions({
    inputSize: 320,
    scoreThreshold: 0.35,
  });
  return liveOpts;
}

/**
 * Run one throwaway detection so TF.js compiles its GPU shaders before the
 * real loop starts — avoids a multi-second freeze on the first camera frame.
 */
export async function warmupDetector(): Promise<void> {
  try {
    const faceapi = await getFaceApi();
    const opts = await liveDetectorOptions();
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    canvas.getContext('2d')?.fillRect(0, 0, 320, 240);
    await faceapi.detectAllFaces(canvas, opts);
  } catch {
    // warmup is best-effort
  }
}

/**
 * Detect exactly one face in a still image element and return its 128-d descriptor.
 * Returns { status: 'ok', descriptor } | { status: 'none' } | { status: 'multiple', count }.
 */
export async function describeSingleFace(
  input: HTMLImageElement | HTMLCanvasElement
): Promise<
  | { status: 'ok'; descriptor: number[] }
  | { status: 'none' }
  | { status: 'multiple'; count: number }
> {
  const faceapi = await getFaceApi();
  const opts = await enrollmentDetectorOptions();
  const results = await faceapi
    .detectAllFaces(input, opts)
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (results.length === 0) return { status: 'none' };
  if (results.length > 1) return { status: 'multiple', count: results.length };
  return { status: 'ok', descriptor: Array.from(results[0].descriptor) };
}
