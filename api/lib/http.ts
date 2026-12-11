// Minimal request/response types (the parts of Vercel's Node runtime we use) and a fetch helper.
import { AppError, ProviderError, sendError } from './errors';

export interface Req {
  method?: string;
  body?: unknown; // Vercel parses JSON bodies for us
}
export interface Res {
  status(code: number): Res;
  json(body: unknown): void;
  setHeader(name: string, value: string): unknown;
}
export type Handler = (req: Req, res: Res) => Promise<void>;

/** Wraps a handler: POST only, JSON body required, errors go through sendError. */
export function postHandler(run: (body: Record<string, unknown>) => Promise<unknown>): Handler {
  return async (req, res) => {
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

/** Reads a required environment variable or fails with a clear server error. */
export function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new AppError(500, 'server_misconfigured', `${name} is not set on the server.`);
  return v;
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