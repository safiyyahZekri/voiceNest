// One error shape for every endpoint: { "error": { "code", "message" } }.
import type { Res } from './http';

/** An error we deliberately return to the client. */
export class AppError extends Error {
  constructor(
    public status: number, // 400, 405, 429, 500, 502
    public code: string, // bad_request, too_large, bad_audio, rate_limited, provider_failed, ...
    message: string,
  ) {
    super(message);
  }
}

/** A provider (Cohere, Groq) answered with an error or didn't answer. */
export class ProviderError extends Error {
  constructor(
    public provider: string,
    public status: number | null, // HTTP status from the provider, null for network/timeout
    message: string,
  ) {
    super(message);
  }
  get rateLimited() {
    return this.status === 429;
  }
  /** Worth trying the other provider: rate limit, provider outage, or no answer. */
  get retryable() {
    return this.status === null || this.status === 429 || this.status >= 500;
  }
}

export const badRequest = (message: string) => new AppError(400, 'bad_request', message);

/** Turns any thrown value into the right status + error body. Never leaks keys or stack traces. */
export function sendError(res: Res, err: unknown) {
  let status = 500;
  let code = 'internal';
  let message = 'Something went wrong on the server.';
  if (err instanceof AppError) {
    ({ status, code, message } = err);
  } else if (err instanceof ProviderError) {
    if (err.rateLimited) {
      status = 429;
      code = 'rate_limited';
      message = `${err.provider} is rate limited. Try again in a minute.`;
    } else {
      status = 502;
      code = 'provider_failed';
      message = `${err.provider} failed${err.status ? ` (HTTP ${err.status})` : ''}.`;
    }
  }
  if (status >= 500) console.error('[voicenest-api]', code, err instanceof Error ? err.message : err);
  res.status(status).json({ error: { code, message } });
}
