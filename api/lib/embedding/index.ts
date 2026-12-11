// Entry point for /embed logic: picks the provider from the EMBEDDER env var (only Gemini for now).
import { AppError } from '../errors';
import type { EmbedRequest, EmbedResponse } from '../types';
import type { Embedder } from './embedder';
import { GeminiEmbedder } from './gemini';

/** EMBEDDER=gemini (default, and the only one for now). */
export function pickEmbedder(env = process.env.EMBEDDER): Embedder {
  switch (env ?? 'gemini') {
    case 'gemini':
      return new GeminiEmbedder();
    default:
      throw new AppError(500, 'server_misconfigured', `Unknown EMBEDDER "${env}".`);
  }
}

export function embed(req: EmbedRequest, embedder: Embedder = pickEmbedder()): Promise<EmbedResponse> {
  return embedder.embed(req.texts, req.kind);
}
