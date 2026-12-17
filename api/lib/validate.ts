// Request validation that follows openapi.yaml. Throws AppError(400) with a message saying what's wrong.
import { AppError, badRequest } from './errors';
import {
  UNSORTED,
  type CancelReminderRequest,
  type CategorizeRequest,
  type Correction,
  type EmbedRequest,
  type ScheduleReminderRequest,
  type TranscribeRequest,
} from './types';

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

// ---- reminders (Web Push) ----

/** Only real browser push services: our server must not post to any other URL a caller names. */
const PUSH_HOSTS = ['push.apple.com', 'fcm.googleapis.com', 'push.services.mozilla.com', 'notify.windows.com'];
const MAX_REMINDER_DAYS = 366;
const MAX_REMINDER_TITLE = 200;
const MAX_REMINDER_BODY = 500;
export const REMINDER_ID_RE = /^rem_[0-9a-f]{32}$/;

const isB64Url = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && /^[A-Za-z0-9_-]+=*$/.test(v);

export function parseScheduleReminder(body: Record<string, unknown>, now = Date.now()): ScheduleReminderRequest {
  const { subscription, at, title, body: text, noteId } = body;
  const sub = subscription as Record<string, unknown> | undefined;
  if (!sub || typeof sub !== 'object' || typeof sub.endpoint !== 'string') throw badRequest('subscription must be a push subscription ({ endpoint, keys }).');
  let url: URL;
  try {
    url = new URL(sub.endpoint);
  } catch {
    throw badRequest('subscription.endpoint is not a URL.');
  }
  const host = url.hostname;
  if (url.protocol !== 'https:' || !PUSH_HOSTS.some((h) => host === h || host.endsWith('.' + h))) {
    throw badRequest('subscription.endpoint must be a browser push service.');
  }
  const keys = sub.keys as Record<string, unknown> | undefined;
  if (!keys || !isB64Url(keys.p256dh, 200) || !isB64Url(keys.auth, 100)) throw badRequest('subscription.keys must have p256dh and auth.');
  if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) throw badRequest('at must be an ISO 8601 date-time.');
  const when = Date.parse(at);
  if (when <= now) throw badRequest('at must be in the future.');
  if (when > now + MAX_REMINDER_DAYS * 86_400_000) throw badRequest(`at must be within ${MAX_REMINDER_DAYS} days.`);
  if (typeof title !== 'string' || title.trim() === '') throw badRequest('title must be a non-empty string.');
  if (typeof text !== 'string') throw badRequest('body must be a string.');
  if (typeof noteId !== 'string' || noteId.length === 0 || noteId.length > 64) throw badRequest('noteId must be the note id.');
  return {
    subscription: { endpoint: sub.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } },
    at: new Date(when).toISOString(),
    title: title.trim().slice(0, MAX_REMINDER_TITLE),
    body: text.trim().slice(0, MAX_REMINDER_BODY),
    noteId,
  };
}

export function parseCancelReminder(body: Record<string, unknown>): CancelReminderRequest {
  if (typeof body.id !== 'string' || !REMINDER_ID_RE.test(body.id)) throw badRequest('id must be a reminder id from /api/v1/reminders.');
  return { id: body.id };
}
