// Request validation that follows openapi.yaml. Throws AppError(400) with a message saying what's wrong.
import { AppError, badRequest } from './errors';
import { UNSORTED, type CategorizeRequest, type Correction, type EmbedRequest, type TranscribeRequest } from './types';

/** Vercel's request body limit is 4.5 MB; base64 adds a third, so the audio itself must stay under ~3.3 MB. */
export const MAX_AUDIO_BYTES = 3_300_000;
const MAX_TEXT = 5000;
const MAX_CATEGORIES = 50;
const MAX_EMBED_TEXTS = 50;
const MAX_EMBED_TEXT = 2000;

const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

export function parseTranscribe(body: Record<string, unknown>): TranscribeRequest & { audio: Buffer } {
  const { audioBase64, mimeType, language } = body;
  if (typeof audioBase64 !== 'string' || audioBase64.length === 0) throw badRequest('audioBase64 is required (the m4a file, base64 encoded).');
  if (mimeType !== 'audio/m4a') throw badRequest('mimeType must be "audio/m4a".');
  if (language !== 'ar' && language !== 'en') throw badRequest('language must be "ar" (Arabic or mixed) or "en".');

  // Accept a data: URL prefix or line breaks, but nothing else.
  const clean = audioBase64.replace(/^data:[^,]*,/, '').replace(/\s/g, '');
  if (!BASE64_RE.test(clean) || clean.length % 4 === 1) throw badRequest('audioBase64 is not valid base64.');
  const audio = Buffer.from(clean, 'base64');
  if (audio.length < 100) throw badRequest('The audio is empty or too short.');
  if (audio.length > MAX_AUDIO_BYTES) throw new AppError(400, 'too_large', 'The recording is too large (max about 3 MB, roughly 3 minutes).');
  return { audioBase64: clean, mimeType, language, audio };
}

export function parseCategorize(body: Record<string, unknown>): CategorizeRequest {
  const { text, categories, corrections, now } = body;
  if (typeof text !== 'string' || text.trim() === '') throw badRequest('text is required.');
  if (text.length > MAX_TEXT) throw new AppError(400, 'too_large', `text is longer than ${MAX_TEXT} characters.`);

  if (!Array.isArray(categories) || !categories.every((c) => typeof c === 'string')) throw badRequest('categories must be an array of strings.');
  if (categories.length > MAX_CATEGORIES) throw badRequest(`At most ${MAX_CATEGORIES} categories.`);
  // Unsorted is always allowed, so drop it (and blanks/duplicates) if the app sent it anyway.
  const cats = [...new Set(categories.map((c) => c.trim()).filter((c) => c && c.toLowerCase() !== UNSORTED.toLowerCase()))];

  if (!Array.isArray(corrections)) throw badRequest('corrections must be an array (can be empty).');
  if (corrections.length > 5) throw badRequest('At most 5 corrections.');
  const corr: Correction[] = corrections.map((c, i) => {
    if (!c || typeof c !== 'object' || typeof c.text !== 'string' || typeof c.category !== 'string') {
      throw badRequest(`corrections[${i}] must be { text, category }.`);
    }
    return { text: c.text.slice(0, 300), category: c.category };
  });

  if (typeof now !== 'string' || Number.isNaN(Date.parse(now))) throw badRequest('now must be an ISO date-time with offset, e.g. 2026-11-27T21:30:00+02:00.');

  return { text: text.trim(), categories: cats, corrections: corr, now };
}

export function parseEmbed(body: Record<string, unknown>): EmbedRequest {
  const { texts, kind } = body;
  if (kind !== 'document' && kind !== 'query') throw badRequest('kind must be "document" (a note) or "query" (search words).');
  if (!Array.isArray(texts) || texts.length === 0) throw badRequest('texts must be a non-empty array of strings.');
  if (texts.length > MAX_EMBED_TEXTS) throw new AppError(400, 'too_large', `At most ${MAX_EMBED_TEXTS} texts per request.`);
  texts.forEach((t, i) => {
    if (typeof t !== 'string' || t.trim() === '') throw badRequest(`texts[${i}] must be a non-empty string.`);
    if (t.length > MAX_EMBED_TEXT) throw new AppError(400, 'too_large', `texts[${i}] is longer than ${MAX_EMBED_TEXT} characters.`);
  });
  return { texts: texts as string[], kind };
}
