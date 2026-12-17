// Google Gemini embedder (model gemini-embedding-001 by default; GEMINI_EMBED_MODEL changes it).
// One batchEmbedContents call embeds up to 50 texts. Task types make notes and search words
// land close together: RETRIEVAL_DOCUMENT for notes, RETRIEVAL_QUERY for what the user types.
// Vectors are cut to 768 numbers (the model's default is 3072: too heavy to store on the phone).
import { fetchJson, withKeys } from '../http';
import type { EmbedKind, EmbedResponse } from '../types';
import { checkVectors, type Embedder } from './embedder';

const DEFAULT_MODEL = 'gemini-embedding-001';
const DIMENSIONS = 768;
const TASK_TYPE: Record<EmbedKind, string> = { document: 'RETRIEVAL_DOCUMENT', query: 'RETRIEVAL_QUERY' };

export class GeminiEmbedder implements Embedder {
  readonly name = 'gemini';
  constructor(private model = process.env.GEMINI_EMBED_MODEL || DEFAULT_MODEL) {}

  async embed(texts: string[], kind: EmbedKind): Promise<EmbedResponse> {
    const j = await withKeys('GEMINI_API_KEY', (key) =>
      fetchJson(
        'Gemini',
        `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:batchEmbedContents`,
        {
          method: 'POST',
          headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requests: texts.map((text) => ({
              model: `models/${this.model}`,
              content: { parts: [{ text }] },
              taskType: TASK_TYPE[kind],
              outputDimensionality: DIMENSIONS,
            })),
          }),
        },
        20000,
      ),
    );
    const vectors = checkVectors(
      'Gemini',
      Array.isArray(j?.embeddings) ? j.embeddings.map((e: any) => e?.values) : undefined,
      texts.length,
    );
    // The size is part of the name: changing it later makes the app embed its notes again.
    return { vectors, model: `${this.model}@${DIMENSIONS}` };
  }
}
