// Groq (Llama) categorizer, JSON mode. Separate free key from Cohere so it doesn't use Cohere's quota.
import { ProviderError } from '../errors';
import { fetchJson, requireEnv } from '../http';
import type { CategorizeRequest, CategorizeResponse } from '../types';
import { sanitize, type Categorizer } from './categorizer';
import { buildMessages } from './prompt';

export class GroqCategorizer implements Categorizer {
  readonly name = 'groq';
  constructor(private model = process.env.GROQ_CHAT_MODEL || 'llama-3.3-70b-versatile') {}

  async categorize(req: CategorizeRequest): Promise<CategorizeResponse> {
    const key = requireEnv('GROQ_API_KEY');
    const j = await fetchJson(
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
          max_tokens: 800,
        }),
      },
      20000,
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
