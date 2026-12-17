// Groq categorizer (model openai/gpt-oss-120b by default; GROQ_CHAT_MODEL changes it), JSON mode.
// Uses the Groq key, so categorizing never spends Cohere's transcription quota.
import { ProviderError } from '../errors';
import { fetchJson, withKeys } from '../http';
import type { CategorizeRequest, CategorizeResponse } from '../types';
import { sanitize, type Categorizer } from './categorizer';
import { buildMessages } from './prompt';

export class GroqCategorizer implements Categorizer {
  readonly name = 'groq';
  constructor(private model = process.env.GROQ_CHAT_MODEL || 'openai/gpt-oss-120b') {}

  private get isReasoning() {
    return this.model.startsWith('openai/gpt-oss');
  }

  async categorize(req: CategorizeRequest): Promise<CategorizeResponse> {
    const j = await withKeys('GROQ_API_KEY', (key) =>
      fetchJson(
        'Groq',
        'https://api.groq.com/openai/v1/chat/completions',
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: this.model,
            messages: buildMessages(req),
            response_format: { type: 'json_object' },
            temperature: 0,
            // gpt-oss models "think" first and that counts toward the limit, so give them room
            // and keep the thinking short. Llama models reject reasoning_effort, so only send it to gpt-oss.
            max_completion_tokens: this.isReasoning ? 3000 : 800,
            ...(this.isReasoning ? { reasoning_effort: 'low' } : {}),
          }),
        },
        20000,
      ),
    );
    const content = j?.choices?.[0]?.message?.content;
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw new ProviderError('Groq', 200, 'model did not return JSON');
    }
    return sanitize(parsed, req);
  }
}
