// Search by meaning. Owner: Person D.
//
// searchAll(query) returns two lists for the Search screen:
//   exact   = today's word search (db.searchNotes, Arabic-aware, works offline)
//   related = notes whose MEANING is close to the query, found by comparing "meaning fingerprints"
//             (embeddings). The query is embedded by the API (kind 'query'); the comparison is done on the phone
//             against the fingerprints saved in SQLite (db.getEmbeddings). Notes already in `exact` are removed.
// If the phone is offline or the API fails, related is [] and offline is true; word search still works.
import { embedTexts } from './api';
import * as db from './db';
import type { ID, Note } from './types';

/**
 * Minimum cosine similarity for a note to count as "related". FIRST GUESS, NOT TUNED.
 * To tune it: save ~20 real Arabic / English / mixed notes, call debugRelatedScores() with queries that
 * should and should not match, and pick a number between the two groups. Then write the final number here.
 * (Fake mode uses word-hash vectors, so its scores mean something different. Tune against the real API.)
 */
export const RELATED_MIN_SCORE = 0.55;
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
    const top = (await scoreAll(q))
      .filter((s) => s.score >= RELATED_MIN_SCORE && !exactIds.has(s.id))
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