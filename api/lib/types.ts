// Mirrors api/openapi.yaml and app/src/lib/types.ts. Change all three together.
export type SpeechLanguage = 'ar' | 'en';

export type TranscribeRequest = { audioBase64: string; mimeType: 'audio/m4a'; language: SpeechLanguage };
export type TranscribeResponse = { text: string; provider: 'cohere' | 'groq' };

export type Correction = { text: string; category: string };
export type CategorizeRequest = { text: string; categories: string[]; corrections: Correction[]; now: string };
export type CategorizeResponse = {
  category: string;
  reminderAt: string | null;
  cleanedText: string;
  title: string;
  keywords: string[];
};

export type EmbedKind = 'document' | 'query';
export type EmbedRequest = { texts: string[]; kind: EmbedKind };
export type EmbedResponse = { vectors: number[][]; model: string };

export const UNSORTED = 'Unsorted';
