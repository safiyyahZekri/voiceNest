// Minimal request/response types (the parts of Vercel's Node runtime we use), CORS for the web app, a fetch helper, and withKeys():
// each key variable may hold several keys separated by commas ("key1,key2"), so when one runs out of its
// daily/monthly quota the next one is used.
import { AppError, ProviderError, sendError } from './errors';

export interface Req {
  method?: string;
  body?: unknown; // Vercel parses JSON bodies for us
}
export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  end(): void;
  setHeader(name: string, value: string): unknown;
}

/** CORS, so the web (iPhone home-screen) app can call us from its own domain. No cookies or user data
 *  ride on these requests and the provider keys never leave the server, so any origin is allowed. */
function allowCors(res: Res): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}
export type Handler = (req: Req, res: Res) => Promise<void>;

/** Wraps a handler: CORS preflight answered, POST only, JSON body required, errors go through sendError. */
export function postHandler(run: (body: Record<string, unknown>) => Promise<unknown>): Handler {
  return async (req, res) => {
    allowCors(res);
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    try {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        throw new AppError(405, 'method_not_allowed', 'Use POST.');
      }
      let body = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch {
          throw new AppError(400, 'bad_request', 'Body must be JSON.');
        }
      }
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw new AppError(400, 'bad_request', 'Body must be a JSON object with Content-Type: application/json.');
      }
      res.status(200).json(await run(body as Record<string, unknown>));
    } catch (err) {
      sendError(res, err);
    }
  };
}

/** All keys in a variable: "k1, k2,k3" → ["k1", "k2", "k3"]. Fails with a clear server error if there are none. */
export function keysOf(name: string): string[] {
  const keys = (process.env[name] ?? '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
  if (keys.length === 0) throw new AppError(500, 'server_misconfigured', `${name} is not set on the server.`);
  return keys;
}

/** Statuses that mean "this key can't be used right now" (quota, rate limit, bad or blocked key): try the next key. */
const KEY_PROBLEM = new Set([401, 402, 403, 429]);

// Index of the key that worked last, per variable. Kept while the server instance is warm, so a used-up
// first key isn't tried again on every request.
const preferred = new Map<string, number>();

/**
 * Runs `call` with the keys from `name`, starting with the one that worked last. Moves to the next key only
 * when the provider rejects the key (401/402/403/429); any other error (bad audio, outage) is thrown at once,
 * because another key wouldn't help. If every key fails, the last error is thrown. Keys are never logged.
 */
export async function withKeys<T>(name: string, call: (key: string) => Promise<T>): Promise<T> {
  const keys = keysOf(name);
  const start = (preferred.get(name) ?? 0) % keys.length;
  let lastError: unknown;
  for (let i = 0; i < keys.length; i++) {
    const at = (start + i) % keys.length;
    try {
      const result = await call(keys[at]);
      preferred.set(name, at);
      return result;
    } catch (e) {
      lastError = e;
      if (!(e instanceof ProviderError && e.status !== null && KEY_PROBLEM.has(e.status))) throw e;
      if (keys.length > 1) console.warn(`[keys] ${name} key #${at + 1} of ${keys.length} refused (HTTP ${e.status}), trying the next one`);
    }
  }
  throw lastError;
}

/** fetch → JSON, mapping failures to ProviderError. */
export async function fetchJson(provider: string, url: string, init: RequestInit, timeoutMs: number): Promise<any> {
  let r: Response;
  let text: string;
  try {
    r = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    text = await r.text();
  } catch (e) {
    throw new ProviderError(provider, null, `request failed: ${e instanceof Error ? e.message : e}`);
  }
  if (!r.ok) throw new ProviderError(provider, r.status, text.slice(0, 300));
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError(provider, r.status, 'response was not JSON');
  }
}