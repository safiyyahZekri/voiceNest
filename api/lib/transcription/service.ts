// The TranscriptionService interface every speech provider implements (Cohere, Groq Whisper), so the
// fallback chain in index.ts can treat them the same. audioForm() builds the multipart upload both use.
import type { SpeechLanguage, TranscribeResponse } from '../types';

export type TranscriberName = TranscribeResponse['provider'];

/** Speech-to-text provider. Takes mp3 bytes, returns plain text. Throws ProviderError on failure. */
export interface TranscriptionService {
  readonly name: TranscriberName;
  transcribe(mp3: Buffer, language: SpeechLanguage): Promise<string>;
}

/** Builds a multipart body with the mp3 as `file` plus text fields. */
export function audioForm(mp3: Buffer, fields: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('file', new Blob([new Uint8Array(mp3)], { type: 'audio/mpeg' }), 'note.mp3');
  return form;
}
