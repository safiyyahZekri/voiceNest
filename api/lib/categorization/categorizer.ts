import { UNSORTED, type CategorizeRequest, type CategorizeResponse } from '../types';

/** Picks one of the user's categories. Throws ProviderError on provider failure. */
export interface Categorizer {
  readonly name: string;
  categorize(req: CategorizeRequest): Promise<CategorizeResponse>;
}

/**
 * Makes whatever the model returned safe to send to the app:
 * category is one of the user's (case-insensitive match → their exact spelling) or Unsorted;
 * reminderAt is a valid future ISO time or null; strings and arrays have the right shape.
 */
export function sanitize(raw: unknown, req: CategorizeRequest): CategorizeResponse {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;

  const wanted = typeof o.category === 'string' ? o.category.trim().toLowerCase() : '';
  const category = req.categories.find((c) => c.toLowerCase() === wanted) ?? UNSORTED;

  let reminderAt: string | null = null;
  if (typeof o.reminderAt === 'string' && o.reminderAt.trim()) {
    const t = Date.parse(o.reminderAt);
    // Allow a minute of slack so "now" isn't rejected; anything earlier is a model mistake.
    if (!Number.isNaN(t) && t > Date.parse(req.now) - 60_000) reminderAt = o.reminderAt.trim();
  }

  const cleanedText = typeof o.cleanedText === 'string' && o.cleanedText.trim() ? o.cleanedText.trim() : req.text;

  let title = typeof o.title === 'string' ? o.title.trim() : '';
  if (!title) title = cleanedText.split(/\s+/).slice(0, 5).join(' ');
  if (title.length > 60) title = title.slice(0, 57).trimEnd() + '...';

  const keywords = Array.isArray(o.keywords)
    ? [...new Set(o.keywords.filter((k): k is string => typeof k === 'string').map((k) => k.trim()).filter(Boolean))].slice(0, 8)
    : [];

  return { category, reminderAt, cleanedText, title, keywords };
}
