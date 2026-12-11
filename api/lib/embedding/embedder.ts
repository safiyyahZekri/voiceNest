// The Embedder interface (so the embedding provider can be swapped) and helpers that run on EVERY
// provider answer before it reaches the app: one vector per text, same order, unit length.
import { ProviderError } from '../errors';
import type { EmbedKind, EmbedResponse } from '../types';

/** Turns texts into "meaning fingerprints". Throws ProviderError on provider failure. */
export interface Embedder {
  readonly name: string;
  embed(texts: string[], kind: EmbedKind): Promise<EmbedResponse>;
}

/** Scales a vector to length 1, so the app can compare vectors with a plain dot product. */
export function toUnitLength(v: number[]): number[] {
  const len = Math.hypot(...v);
  return len === 0 ? v : v.map((x) => x / len);
}

/**
 * Checks what the provider returned: an array with one non-empty numeric vector per text.
 * Anything else is a provider failure (502), never passed on to the app.
 */
export function checkVectors(provider: string, raw: unknown, expected: number): number[][] {
  if (!Array.isArray(raw) || raw.length !== expected) {
    throw new ProviderError(provider, 200, `expected ${expected} vectors, got ${Array.isArray(raw) ? raw.length : 'none'}`);
  }
  return raw.map((v, i) => {
    if (!Array.isArray(v) || v.length === 0 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) {
      throw new ProviderError(provider, 200, `vector ${i} is not a list of numbers`);
    }
    return toUnitLength(v);
  });
}
