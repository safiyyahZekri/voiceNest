// Transcribe logic: m4a → mp3 → primary provider, falling back to the other one.
import { m4aToMp3 } from '../audio';
import { ProviderError } from '../errors';
import type { TranscribeRequest, TranscribeResponse } from '../types';
import { CohereTranscriber } from './cohere';
import { GroqWhisperTranscriber } from './groq-whisper';
import type { TranscriberName, TranscriptionService } from './service';

const PROVIDERS: Record<TranscriberName, () => TranscriptionService> = {
  cohere: () => new CohereTranscriber(),
  groq: () => new GroqWhisperTranscriber(),
};

/** TRANSCRIBER=cohere (default) → [Cohere, Groq]; TRANSCRIBER=groq → [Groq, Cohere]. */
export function transcriberChain(env = process.env.TRANSCRIBER): TranscriptionService[] {
  const primary: TranscriberName = env === 'groq' ? 'groq' : 'cohere';
  const fallback: TranscriberName = primary === 'cohere' ? 'groq' : 'cohere';
  return [PROVIDERS[primary](), PROVIDERS[fallback]()];
}

/**
 * Tries each provider in order. Moves to the next one only on a rate limit (429), a provider
 * outage (5xx) or no answer; any other error (e.g. 400, 401) is returned straight away.
 */
export async function transcribe(
  req: TranscribeRequest & { audio: Buffer },
  chain: TranscriptionService[] = transcriberChain(),
  convert: (m4a: Buffer) => Promise<Buffer> = m4aToMp3,
): Promise<TranscribeResponse> {
  const mp3 = await convert(req.audio);
  let lastError: unknown;
  for (const provider of chain) {
    try {
      const text = await provider.transcribe(mp3, req.language);
      return { text, provider: provider.name };
    } catch (e) {
      lastError = e;
      if (!(e instanceof ProviderError && e.retryable)) throw e;
      console.warn(`[transcribe] ${provider.name} failed (${e.status ?? 'no response'}), trying next provider`);
    }
  }
  throw lastError;
}
