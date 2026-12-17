// Cohere Transcribe Arabic. Best on our benchmark (33.2% WER overall). Trial: 5 req/min, 1,000/month.
import { fetchJson, withKeys } from '../http';
import type { SpeechLanguage } from '../types';
import { audioForm, type TranscriptionService } from './service';

export class CohereTranscriber implements TranscriptionService {
  readonly name = 'cohere' as const;
  constructor(private model = process.env.COHERE_TRANSCRIBE_MODEL || 'cohere-transcribe-arabic-07-2026') {}

  async transcribe(mp3: Buffer, language: SpeechLanguage): Promise<string> {
    const j = await withKeys('COHERE_API_KEY', (key) =>
      fetchJson(
        'Cohere',
        'https://api.cohere.com/v2/audio/transcriptions',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}` },
          // Cohere requires a language. 'ar' also handles Egyptian/English mixing.
          body: audioForm(mp3, { model: this.model, language }),
        },
        22000, // with ffmpeg (10 s) and the Groq fallback (20 s) this stays under maxDuration 60 s
      ),
    );
    return typeof j?.text === 'string' ? j.text.trim() : '';
  }
}
