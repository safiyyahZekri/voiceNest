// Entry point for /categorize logic: picks the provider from the CATEGORIZER env var (only Groq for now).
import { AppError } from '../errors';
import type { CategorizeRequest, CategorizeResponse } from '../types';
import type { Categorizer } from './categorizer';
import { GroqCategorizer } from './groq';

/** CATEGORIZER=groq (default, and the only one for now). */
export function pickCategorizer(env = process.env.CATEGORIZER): Categorizer {
  switch (env ?? 'groq') {
    case 'groq':
      return new GroqCategorizer();
    default:
      throw new AppError(500, 'server_misconfigured', `Unknown CATEGORIZER "${env}".`);
  }
}

export function categorize(req: CategorizeRequest, categorizer: Categorizer = pickCategorizer()): Promise<CategorizeResponse> {
  return categorizer.categorize(req);
}
