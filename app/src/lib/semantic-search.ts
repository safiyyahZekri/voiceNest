// Search by meaning. Owner: Person D.
//
// searchAll(query) returns two lists for the Search screen:
//   exact   = today's word search (db.searchNotes, Arabic-aware, works offline)
//   related = notes whose MEANING is close to the query, found by comparing "meaning fingerprints"
//             (embeddings). The query is embedded by the API (kind 'query'); the comparison is done on the phone
//             against the fingerprints saved in SQLite (db.getEmbeddings). Notes already in `exact` are removed.
// If the phone is offline or the API fails, related is [] and offline is true; word search still works.
// findUnsortedMatches(name) uses the same two searches to fill the "Move matching notes" sheet (Figma 06d).
import { embedTexts } from './api';
import * as db from './db';
import { UNSORTED_ID, type ID, type Note } from './types';

/**
 * A note counts as "related" when BOTH hold:
 *   score >= RELATED_MIN_SCORE                   (a floor: clearly unrelated notes never show)
 *   score >= best score - RELATED_MARGIN          (close to the best match for THIS query)
 * Why two rules: Gemini scores shift from query to query ("doctor" finds the right note at 0.58,
 * while "شوبنج" gives a wrong note 0.66), so no single cutoff works; the ranking itself is good.
 * Tuned 2026-12-11 on the live API (gemini-embedding-001@768): 20 notes (Egyptian Arabic / English /
 * mixed) × 10 queries in both languages, 2 right notes each.
 *   0.55 alone: 20/20 found, 128 wrong   ·   0.61 alone: 18/20 found, 13 wrong
 *   0.58 + margin 0.04: 18/20 found, 3 wrong  ← chosen
 * Re-tune with debugRelatedScores() if the model changes. (Fake mode's word-hash scores mean something else.)
 */
export const RELATED_MIN_SCORE = 0.58;
export const RELATED_MARGIN = 0.04;
const MAX_RELATED = 10;
const MIN_QUERY_CHARS = 2; // don't call the API for a single typed letter
const MAX_QUERY_CHARS = 2000; // the API refuses longer texts

export type SearchResult = { exact: Note[]; related: Note[]; offline: boolean };

/** Cosine similarity: 1 = same meaning, near 0 = unrelated. 0 if the vectors can't be compared. */
export function cosine(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na === 0 || nb === 0 ? 0 : dot / Math.sqrt(na * nb);
}

/** Embeds the query and scores every stored note with the same model. Best first. Throws ApiError if the API fails. */
async function scoreAll(query: string): Promise<{ id: ID; score: number }[]> {
  const stored = await db.getEmbeddings();
  if (stored.length === 0) return [];
  const { vectors, model } = await embedTexts([query.slice(0, MAX_QUERY_CHARS)], 'query');
  const q = vectors[0];
  if (!q) return [];
  return stored
    .filter((e) => e.model === model) // vectors from another model can't be compared
    .map((e) => ({ id: e.id, score: cosine(q, e.vector) }))
    .sort((a, b) => b.score - a.score);
}

export async function searchAll(query: string): Promise<SearchResult> {
  const q = query.trim();
  if (!q) return { exact: [], related: [], offline: false };

  const exact = await db.searchNotes(q);
  if (q.length < MIN_QUERY_CHARS) return { exact, related: [], offline: false };

  try {
    const exactIds = new Set(exact.map((n) => n.id));
    const scored = await scoreAll(q); // best first
    const best = scored[0]?.score ?? 0;
    const top = scored
      .filter((s) => s.score >= RELATED_MIN_SCORE && s.score >= best - RELATED_MARGIN && !exactIds.has(s.id))
      .slice(0, MAX_RELATED);
    const notes = await Promise.all(top.map((s) => db.getNote(s.id)));
    const related = notes.filter((n): n is Note => n !== null && n.deletedAt === null);
    return { exact, related, offline: false };
  } catch {
    return { exact, related: [], offline: true }; // offline or the API failed
  }
}

/** For tuning RELATED_MIN_SCORE only (log it, don't ship UI on it): the 10 best scores with titles. */
export async function debugRelatedScores(query: string): Promise<{ title: string; score: number }[]> {
  const scores = (await scoreAll(query.trim())).slice(0, 10);
  const notes = await Promise.all(scores.map((s) => db.getNote(s.id)));
  return scores.map((s, i) => ({ title: notes[i]?.title || notes[i]?.body.slice(0, 40) || s.id, score: Number(s.score.toFixed(3)) }));
}
/**
 * Unsorted notes that seem to belong in a just-created category (Figma 06d): word matches on the name, plus
 * notes close in meaning (same rules as "Related by meaning"). Offline: word matches only. Never throws.
 */
export async function findUnsortedMatches(categoryName: string): Promise<Note[]> {
  try {
    const { exact, related } = await searchAll(categoryName);
    const seen = new Set<ID>();
    return [...exact, ...related].filter((n) => {
      if (n.categoryId !== UNSORTED_ID || seen.has(n.id)) return false;
      seen.add(n.id);
      return true;
    });
  } catch {
    return [];
  }
}
