// Groq Whisper large-v3: the fallback when Cohere is rate limited or down.
import { fetchJson, withKeys } from '../http';
import type { SpeechLanguage } from '../types';
import { audioForm, type TranscriptionService } from './service';

// Whisper copies the style of its prompt: English words in Latin letters inside Arabic.
// Same prompt as the benchmark (tools/stt-bench), deliberately with words not in the test clips.
const MIX_PROMPT = 'بعتلك الfile على الgroup وهنعمل call بالليل';

export class GroqWhisperTranscriber implements TranscriptionService {
  readonly name = 'groq' as const;
  constructor(private model = process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3') {}

  async transcribe(mp3: Buffer, language: SpeechLanguage): Promise<string> {
    const fields: Record<string, string> = { model: this.model, language, temperature: '0', response_format: 'json' };
    if (language === 'ar') fields.prompt = MIX_PROMPT;
    const j = await withKeys('GROQ_API_KEY', (key) =>
      fetchJson(
        'Groq',
        'https://api.groq.com/openai/v1/audio/transcriptions',
        { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: audioForm(mp3, fields) },
        20000,
      ),
    );
    return typeof j?.text === 'string' ? j.text.trim() : '';
  }
}
