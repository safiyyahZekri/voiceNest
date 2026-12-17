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
  /** Only when category is Unsorted: a short name for a NEW category that would fit (else null). */
  newCategory: string | null;
  /** When the note mixes unrelated topics: the user's own text cut into one piece per topic (else []). */
  parts: string[];
};

export type EmbedKind = 'document' | 'query';
export type EmbedRequest = { texts: string[]; kind: EmbedKind };
export type EmbedResponse = { vectors: number[][]; model: string };

export const UNSORTED = 'Unsorted';

// ---- reminders for the web (iPhone home-screen) app: Web Push, scheduled with QStash ----

/** A browser push subscription, as PushSubscription.toJSON() gives it. */
export type PushSubscriptionJSON = { endpoint: string; keys: { p256dh: string; auth: string } };
export type ScheduleReminderRequest = {
  subscription: PushSubscriptionJSON;
  /** When to notify (ISO 8601, in the future). */
  at: string;
  title: string;
  body: string;
  noteId: string;
};
/** id: cancels this reminder (stays the same across the 6-day hops of a far-off reminder). */
export type ScheduleReminderResponse = { id: string };
export type CancelReminderRequest = { id: string };
export type CancelReminderResponse = { cancelled: true };
