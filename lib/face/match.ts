// Pure matching math — no face-api / DOM dependency, so it's testable and can run
// anywhere. Distances are Euclidean over 128-d descriptors, exactly what face-api
// uses internally for face recognition.

export const DEFAULT_THRESHOLD = 0.55;

export function euclideanDistance(a: number[] | Float32Array, b: number[] | Float32Array): number {
  if (a.length !== b.length) {
    throw new Error(`descriptor length mismatch: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export interface WatchlistCandidate {
  watchlistId: string;
  name: string;
  /** all enrolled descriptors for this person */
  descriptors: number[][];
}

export interface MatchResult {
  watchlistId: string;
  name: string;
  distance: number;
  /** confidence presented to the operator = 1 - distance, clamped to [0,1] */
  confidence: number;
}

/**
 * Find the best-matching watchlist person for a single probe descriptor.
 * Returns null when the closest person is still farther than `threshold`.
 */
export function bestMatch(
  probe: number[] | Float32Array,
  candidates: WatchlistCandidate[],
  threshold = DEFAULT_THRESHOLD
): MatchResult | null {
  let best: MatchResult | null = null;

  for (const cand of candidates) {
    for (const descriptor of cand.descriptors) {
      const distance = euclideanDistance(probe, descriptor);
      if (best === null || distance < best.distance) {
        best = {
          watchlistId: cand.watchlistId,
          name: cand.name,
          distance,
          confidence: Math.max(0, Math.min(1, 1 - distance)),
        };
      }
    }
  }

  if (best === null || best.distance > threshold) return null;
  return best;
}
