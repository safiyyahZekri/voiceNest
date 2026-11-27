// The app's only door to the backend. Owner: Person B.
// Contract: api/openapi.yaml. With no EXPO_PUBLIC_API_URL set, every call returns a fake answer
// so the rest of the team can build the full flow first.
import { readAudioBase64 } from './audio-files';
import { API_BASE_URL, DEFAULT_SPEECH_LANGUAGE, USE_FAKE_API } from './config';
import {
  UNSORTED_NAME,
  type ApiErrorBody,
  type CategorizeRequest,
  type CategorizeResponse,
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
  const fallback: CategorizeResponse = { category: UNSORTED_NAME, reminderAt: null, cleanedText: req.text, title: '', keywords: [] };
  try {
    const res = USE_FAKE_API
      ? await fakeCategorize(req)
      : await post<CategorizeRequest, CategorizeResponse>('/api/v1/categorize', { ...req, now: localIsoNow() });
    // The server validates too, but never trust a category that isn't in the user's list.
    return req.categories.includes(res.category) ? res : { ...res, category: UNSORTED_NAME };
  } catch {
    return fallback;
  }
}

// ---- helpers ----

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
  return {
    category: hit?.[1] ?? UNSORTED_NAME,
    reminderAt: null,
    cleanedText: req.text,
    title: req.text.split(/\s+/).slice(0, 5).join(' '),
    keywords: [],
  };
}
