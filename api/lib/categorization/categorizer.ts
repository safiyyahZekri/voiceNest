// The Categorizer interface (so the AI provider can be swapped) and sanitize(), the safety check that
// runs on EVERY model answer before it reaches the app: category must be one of the user's (else
// "Unsorted"), reminder must be a valid future time, and cleanedText falls back to the user's own text
// if the model translated or summarized it. newCategory and parts are checked the same way.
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

  let cleanedText = typeof o.cleanedText === 'string' && o.cleanedText.trim() ? o.cleanedText.trim() : req.text;
  // Safety net: the model sometimes translates or summarizes. If the note had Arabic and the
  // "cleaned" text lost most of it, or shrank to under half the length, keep the user's own text.
  const ar = arabicLetters(req.text);
  if ((ar >= 5 && arabicLetters(cleanedText) < ar * 0.5) || cleanedText.length < req.text.length * 0.5) cleanedText = req.text;

  let title = typeof o.title === 'string' ? o.title.trim() : '';
  if (!title) title = cleanedText.split(/\s+/).slice(0, 5).join(' ');
  if (title.length > 60) title = title.slice(0, 57).trimEnd() + '...';

  const keywords = Array.isArray(o.keywords)
    ? [...new Set(o.keywords.filter((k): k is string => typeof k === 'string').map((k) => k.trim()).filter(Boolean))].slice(0, 8)
    : [];

  // A new-category idea only makes sense when nothing fitted, and must not repeat an existing name.
  let newCategory: string | null = null;
  if (category === UNSORTED && typeof o.newCategory === 'string') {
    const name = o.newCategory.trim().replace(/\s+/g, ' ');
    const taken = [...req.categories, UNSORTED].some((c) => c.toLowerCase() === name.toLowerCase());
    if (name && name.length <= 24 && name.split(' ').length <= 3 && !taken) newCategory = name;
  }

  // Split pieces must be the user's own words: 2–5 non-empty pieces that together keep most of the text.
  let parts: string[] = [];
  if (Array.isArray(o.parts)) {
    const ps = o.parts.filter((p): p is string => typeof p === 'string').map((p) => p.trim()).filter(Boolean);
    const total = ps.reduce((n, p) => n + p.length, 0);
    if (ps.length >= 2 && ps.length <= 5 && total >= cleanedText.length * 0.6 && total <= cleanedText.length * 1.3) parts = ps;
  }

  return { category, reminderAt, cleanedText, title, keywords, newCategory, parts };
}

const arabicLetters = (s: string) => (s.match(/[\u0600-\u06FF]/g) ?? []).length;
