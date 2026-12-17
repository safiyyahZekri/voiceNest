// Shared contract for the whole app. Changing anything here affects everyone:
// agree in the group chat first.

/** UUID v4, created on the phone (see newId() in db.ts). */
export type ID = string;

/** Every stored row has these, so we can add sync later without a rewrite. */
export type SyncFields = {
  id: ID;
  ownerId: 'local'; // becomes a real user id if we ever add accounts
  createdAt: string; // ISO
  updatedAt: string; // ISO
  deletedAt: string | null; // soft delete
};

/** Unsorted is a real category, created on first launch. It can't be renamed or deleted. */
export const UNSORTED_ID: ID = '00000000-0000-4000-8000-000000000000';
export const UNSORTED_NAME = 'Unsorted';

export type Category = SyncFields & {
  name: string;
  isSystem: boolean; // true only for Unsorted
};
export type CategoryWithCount = Category & { noteCount: number };

/**
 * pending = saved, but the audio isn't transcribed yet (offline, or the API failed)
 * ready   = has text; may still be waiting for a category (categorySource 'none')
 */
export type NoteStatus = 'pending' | 'ready';

/** Who chose the category. A 'user' category is never overwritten by the AI. */
export type CategorySource = 'none' | 'ai' | 'user';

export type Note = SyncFields & {
  title: string;
  body: string;
  categoryId: ID; // UNSORTED_ID until organized
  categorySource: CategorySource;
  /** What the AI suggested. If it differs from categoryId, the user changed it (Milestone 3 metric). */
  aiSuggestedCategoryId: ID | null;
  source: 'voice' | 'text';
  status: NoteStatus;
  audioUri: string | null; // deleted after transcription
  reminderAt: string | null; // ISO; the real time, not a label
  reminderNotificationId: string | null; // from expo-notifications, to cancel it
  keywords: string[];
  /** Starred by the user. NOT a category: a favourite stays in its own category AND shows in /favorites. */
  isFavorite: boolean;
  /** The event added to the phone's calendar for this reminder (Settings › Add to calendar), to update/delete it. */
  calendarEventId: string | null;
  /** "Ring as an alarm": also set in the phone's Clock app when saved (Android, ≤ 24 h ahead). */
  alarm: boolean;
};

export const aiChanged = (n: Note) => n.aiSuggestedCategoryId !== null && n.aiSuggestedCategoryId !== n.categoryId;

/** Fields a caller may set when creating a note. Everything else gets a default. */
export type NewNote = Partial<Omit<Note, keyof SyncFields>> & { id?: ID };
/** Fields a caller may change on an existing note. */
export type NotePatch = Partial<Omit<Note, keyof SyncFields>>;

/** A past case where the user overrode the AI. Sent to /categorize as few-shot examples. */
export type Correction = { text: string; category: string };

// ---- Backend contract (mirrors api/openapi.yaml) ----

/** 'ar' for Egyptian Arabic or mixed speech, 'en' for English. Cohere requires it. */
export type SpeechLanguage = 'ar' | 'en';

export type TranscribeRequest = { audioBase64: string; mimeType: 'audio/m4a'; language: SpeechLanguage };
export type TranscribeResponse = { text: string; provider: 'cohere' | 'groq' };

export type CategorizeRequest = {
  text: string;
  categories: string[]; // the user's category names, without Unsorted
  corrections: Correction[];
  now: string; // ISO with offset, so "tomorrow at 9" resolves in the user's time zone
};
export type CategorizeResponse = {
  category: string; // one of `categories`, or "Unsorted"
  reminderAt: string | null; // ISO
  cleanedText: string;
  title: string;
  keywords: string[];
  /** Only when category is Unsorted: a short name for a new category that would fit. Optional: an older server omits it. */
  newCategory?: string | null;
  /** When the note mixes unrelated topics: its text cut into one piece per topic. Optional: an older server omits it. */
  parts?: string[];
};

/**
 * Search by meaning: text → a "meaning fingerprint" (embedding vector). Notes with similar meaning get
 * similar vectors, in any language. 'document' = a note being stored, 'query' = what the user searches for
 * (some models embed the two slightly differently, so always say which).
 */
export type EmbedKind = 'document' | 'query';
export type EmbedRequest = { texts: string[]; kind: EmbedKind }; // 1–50 texts, each ≤ 2000 characters
export type EmbedResponse = {
  vectors: number[][]; // one per text, same order
  model: string; // stored with each note's vector; a different model = the note is embedded again
};

/** Web app reminders (POST /api/v1/reminders): Web Push, held by the server's scheduler until `at`. */
export type PushSubscriptionJSON = { endpoint: string; keys: { p256dh: string; auth: string } };
export type ScheduleReminderRequest = { subscription: PushSubscriptionJSON; at: string; title: string; body: string; noteId: string };
export type ScheduleReminderResponse = { id: string }; // "rem_…": stored as the note's reminderNotificationId
export type CancelReminderRequest = { id: string };

/** The one error shape every endpoint returns. */
export type ApiErrorBody = { error: { code: string; message: string } };
