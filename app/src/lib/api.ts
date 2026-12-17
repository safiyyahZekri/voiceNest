// The app's only door to the backend. Owner: Person B.
// Contract: api/openapi.yaml. With no EXPO_PUBLIC_API_URL set, every call returns a fake answer
// so the rest of the team can build the full flow first.
import { readAudioBase64 } from './audio-files';
import { API_BASE_URL, DEFAULT_SPEECH_LANGUAGE, USE_FAKE_API } from './config';
import { normalize } from './normalize';
import {
  UNSORTED_NAME,
  type ApiErrorBody,
  type CategorizeRequest,
  type CancelReminderRequest,
  type CategorizeResponse,
  type EmbedKind,
  type EmbedRequest,
  type EmbedResponse,
  type ScheduleReminderRequest,
  type ScheduleReminderResponse,
  type SpeechLanguage,
  type TranscribeRequest,
  type TranscribeResponse,
} from './types';

export class ApiError extends Error {
  constructor(
    public code: string, // e.g. 'network', 'timeout', 'rate_limited', 'bad_request'
    message: string,
  ) {
    super(message);
  }
}

// ---- apiClient ----

/** One hook for adding headers later (e.g. auth). */
let extraHeaders: () => Record<string, string> = () => ({});
export function setHeaderProvider(fn: () => Record<string, string>) {
  extraHeaders = fn;
}

async function post<Req, Res>(path: string, body: Req, timeoutMs = 30000): Promise<Res> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...extraHeaders() },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (e) {
    throw new ApiError(controller.signal.aborted ? 'timeout' : 'network', String(e));
  } finally {
    clearTimeout(timer);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = (json as ApiErrorBody | null)?.error;
    throw new ApiError(err?.code ?? `http_${res.status}`, err?.message ?? res.statusText);
  }
  return json as Res;
}

// ---- endpoints ----

/** Throws ApiError on failure. The caller keeps the note as 'pending' and retries later. */
export async function transcribeAudio(fileUri: string, language: SpeechLanguage = DEFAULT_SPEECH_LANGUAGE): Promise<TranscribeResponse> {
  if (USE_FAKE_API) {
    await delay(1500);
    return { text: 'عندي meeting مع التيم بكرة الساعة 10، ولازم أراجع ال lecture notes قبلها.', provider: 'cohere' };
  }
  let audioBase64: string;
  try {
    audioBase64 = await readAudioBase64(fileUri);
  } catch (e) {
    // The recording file is gone or unreadable: retrying won't help, so don't report it as a network error.
    throw new ApiError('audio_missing', `Could not read the recording: ${String(e)}`);
  }
  return post<TranscribeRequest, TranscribeResponse>('/api/v1/transcribe', { audioBase64, mimeType: 'audio/m4a', language }, 60000);
}

/** Never throws: on any failure it returns Unsorted with the text unchanged, so saving is never blocked. */
export async function categorizeNote(req: Omit<CategorizeRequest, 'now'>): Promise<CategorizeResponse> {
  const fallback: CategorizeResponse = { category: UNSORTED_NAME, reminderAt: null, cleanedText: req.text, title: '', keywords: [], newCategory: null, parts: [] };
  try {
    const res = USE_FAKE_API
      ? await fakeCategorize(req)
      : await post<CategorizeRequest, CategorizeResponse>('/api/v1/categorize', { ...req, now: localIsoNow() });
    // The server validates too, but never trust a category that isn't in the user's list.
    const safe = { newCategory: null, parts: [], ...res };
    return req.categories.includes(res.category) ? safe : { ...safe, category: UNSORTED_NAME };
  } catch {
    return fallback;
  }
}

/**
 * Meaning fingerprints for search (one vector per text, same order). Throws ApiError on failure:
 * callers treat that as "try later" (notes) or "word search only" (queries).
 * Fake mode: word-hash vectors, so texts sharing words come out similar — enough to build the flow.
 */
export async function embedTexts(texts: string[], kind: EmbedKind): Promise<EmbedResponse> {
  if (texts.length === 0) return { vectors: [], model: USE_FAKE_API ? FAKE_EMBED_MODEL : '' };
  if (USE_FAKE_API) {
    await delay(300);
    return { vectors: texts.map(fakeVector), model: FAKE_EMBED_MODEL };
  }
  return post<EmbedRequest, EmbedResponse>('/api/v1/embed', { texts, kind }, 25000);
}

/** Web app only: the server sends this reminder by Web Push at req.at. Returns its id (to cancel). */
export async function scheduleWebReminder(req: ScheduleReminderRequest): Promise<ScheduleReminderResponse> {
  if (USE_FAKE_API) return { id: `rem_${'0'.repeat(32)}` };
  return post<ScheduleReminderRequest, ScheduleReminderResponse>('/api/v1/reminders', req, 15000);
}

/** Web app only: cancels a reminder from scheduleWebReminder (fine if it already fired). */
export async function cancelWebReminder(id: string): Promise<void> {
  if (USE_FAKE_API) return;
  await post<CancelReminderRequest, unknown>('/api/v1/reminders/cancel', { id }, 15000);
}

// ---- helpers ----

const FAKE_EMBED_MODEL = 'fake-word-hash-64';

/** Same text → same vector; shared (normalized) words → similar vectors. Unit length, 64 numbers. */
function fakeVector(text: string): number[] {
  const v = new Array<number>(64).fill(0);
  for (const word of normalize(text).split(' ')) {
    if (!word) continue;
    let h = 2166136261; // FNV-1a hash of the word picks its slot
    for (let i = 0; i < word.length; i++) h = Math.imul(h ^ word.charCodeAt(i), 16777619);
    const slot = (h >>> 0) % 64;
    v.splice(slot, 1, (v.at(slot) ?? 0) + 1);
  }
  const len = Math.hypot(...v) || 1;
  return v.map((x) => x / len);
}

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Local time with offset, e.g. 2026-11-27T21:30:00+02:00. */
function localIsoNow() {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
  const local = new Date(d.getTime() + off * 60000).toISOString().slice(0, 19);
  return `${local}${sign}${pad(off / 60)}:${pad(off % 60)}`;
}

async function fakeCategorize(req: Omit<CategorizeRequest, 'now'>): Promise<CategorizeResponse> {
  await delay(600);
  const t = req.text.toLowerCase();
  const rules: [RegExp, string][] = [
    [/lecture|exam|assignment|study|محاضر|امتحان/, 'University'],
    [/meeting|client|report|شغل/, 'Work'],
    [/buy|pharmacy|groceries|اشتري/, 'Errands'],
  ];
  const hit = rules.find(([re, name]) => re.test(t) && req.categories.includes(name));
  const gym = !hit && /gym|جيم|تمرين/.test(t) && !req.categories.some((c) => c.toLowerCase() === 'gym');
  // Fake split: sentences that each match a different rule become separate pieces.
  const sentences = req.text.split(/(?<=[.!?؟])\s+/).filter(Boolean);
  const topics = new Set(sentences.map((s) => rules.findIndex(([re]) => re.test(s.toLowerCase()))).filter((i) => i >= 0));
  return {
    category: hit?.[1] ?? UNSORTED_NAME,
    reminderAt: null,
    cleanedText: req.text,
    title: req.text.split(/\s+/).slice(0, 5).join(' '),
    keywords: [],
    newCategory: gym ? 'Gym' : null,
    parts: topics.size >= 2 ? sentences : [],
  };
}
