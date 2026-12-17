// Capture → transcribe → organize, plus the offline queue. Owner: Person D (Person C calls the voice parts).
//
// Rules (from CLAUDE.md):
// - Never block capture: the note is saved BEFORE any network call.
// - Retries reuse the note's id, so nothing is duplicated.
// - A category the user picked (categorySource 'user') is never overwritten.
// - Audio is deleted after transcription.
// - Search by meaning: every ready note gets an embedding ("meaning fingerprint") made from
//   title + body + keywords. indexNote() does one note right after a save; processQueue() backfills the rest.
//   Embedding never blocks or fails a save: offline or API errors are swallowed and retried later.
// - Round 3: organize() also hands "Ring as an alarm" to the Clock app and keeps the phone-calendar event
//   in step (Settings › Add to calendar). Splitting one recording into several notes: splitByKeyword()
//   ("new note" / "نوت جديدة"), the AI's `parts`, a short-lived split cache, and saveSplit().
// - Web app: a reminder set offline (or before notifications were allowed) is handed to the server by
//   processQueue() once it can be (reminders there are sent by the server, see reminders-service).
import { Platform } from 'react-native';
import { ApiError, categorizeNote, embedTexts, transcribeAudio } from './api';
import { alarmPossible, setPhoneAlarm } from './alarm';
import { deleteAudio } from './audio-files';
import { deleteCalendarEvent, syncCalendarEvent } from './calendar';
import * as db from './db';
import { cancelReminder, scheduleReminder } from './reminders-service';
import { UNSORTED_ID, type ID, type Note } from './types';

const EMBED_BATCH = 50; // the API takes 1–50 texts per call
const EMBED_MAX_CHARS = 2000; // the API refuses longer texts
const EMBED_MODEL_KEY = 'embedModel'; // settings key: the model that made the newest fingerprints

/** Where a note was started: from a category page (that category, the user's choice) or Favourites (starred). */
export type CaptureTarget = { categoryId?: ID; isFavorite?: boolean };
const targetFields = (t: CaptureTarget) => ({
  ...(t.categoryId && t.categoryId !== UNSORTED_ID && { categoryId: t.categoryId, categorySource: 'user' as const }),
  ...(t.isFavorite && { isFavorite: true }),
});

/** Step 1 (voice): save the recording right away as a pending note. Then call transcribe(). */
export function captureVoice(audioUri: string, target: CaptureTarget = {}): Promise<Note> {
  return db.saveNote({ source: 'voice', status: 'pending', audioUri, ...targetFields(target) });
}

/** Step 1 (typed): save the text right away. */
export function captureText(text: string, title = '', isFavorite = false): Promise<Note> {
  return db.saveNote({ source: 'text', status: 'ready', body: text, title, isFavorite });
}

/** Save edits made on the "Edit new note" screen before the user picks a category. */
export async function saveEdits(noteId: ID, edits: { title?: string; body?: string; isFavorite?: boolean }): Promise<Note> {
  const note = await db.updateNote(noteId, {
    ...(edits.title !== undefined && { title: edits.title }),
    ...(edits.body !== undefined && { body: edits.body }),
    ...(edits.isFavorite !== undefined && { isFavorite: edits.isFavorite }),
  });
  // Only a text change makes the old fingerprint stale; starring alone doesn't.
  if (edits.title !== undefined || edits.body !== undefined) void indexNote(noteId);
  return note;
}

/**
 * Step 2 (voice): turn the audio into text. Throws ApiError if offline or the API fails:
 * the note stays 'pending' and the queue retries it later, so show "Saved offline", not an error.
 */
export async function transcribe(noteId: ID): Promise<Note> {
  const note = await mustGet(noteId);
  if (note.status === 'ready' || !note.audioUri) return note;
  const { text } = await transcribeAudio(note.audioUri);
  const updated = await db.updateNote(noteId, { body: text, status: 'ready', audioUri: null });
  await deleteAudio(note.audioUri);
  return updated;
}

/** Add a new recording's text to the end of a saved note (Figma 10). Throws ApiError on failure. */
export async function appendRecording(noteId: ID, audioUri: string): Promise<Note> {
  const note = await mustGet(noteId);
  const { text } = await transcribeAudio(audioUri);
  await deleteAudio(audioUri);
  const updated = await db.updateNote(noteId, { body: note.body ? `${note.body}\n\n${text}` : text });
  void indexNote(noteId); // the text changed: new meaning fingerprint (not awaited, never throws)
  return updated;
}

export type Suggestion = {
  categoryId: ID;
  title: string;
  reminderAt: string | null;
  keywords: string[];
  /** When nothing fits (Unsorted): a name for a new category the AI would make (Figma 03c7). */
  newCategory: string | null;
  /** The note mixes topics: its text cut into one piece per topic (Figma 03d), else []. */
  parts: string[];
  /** The same text with transcription mistakes and filler removed (never translated or summarized). */
  cleanedText: string;
};

/** Ask the AI about any text (a note, or one piece of a split). Never throws; falls back to Unsorted. */
export async function suggestText(text: string): Promise<Suggestion> {
  const categories = (await db.getCategories()).filter((c) => c.id !== UNSORTED_ID);
  const res = await categorizeNote({
    text,
    categories: categories.map((c) => c.name),
    corrections: await db.getRecentCorrections(),
  });
  const categoryId = categories.find((c) => c.name === res.category)?.id ?? UNSORTED_ID;
  return {
    categoryId,
    title: res.title,
    reminderAt: res.reminderAt,
    keywords: res.keywords,
    newCategory: categoryId === UNSORTED_ID ? (res.newCategory ?? null) : null,
    parts: res.parts ?? [],
    cleanedText: res.cleanedText || text,
  };
}

/** Step 3: ask the AI for a category. Never throws; falls back to Unsorted. Remembers the suggestion. */
export async function suggest(noteId: ID): Promise<Suggestion> {
  const note = await mustGet(noteId);
  const s = await suggestText(note.body);
  await db.updateNote(noteId, { aiSuggestedCategoryId: s.categoryId, keywords: s.keywords });
  return s;
}

/** Step 4: the user confirmed (Save on Organize, or Save on a saved note). */
export async function organize(
  noteId: ID,
  input: {
    categoryId: ID;
    title?: string;
    body?: string;
    reminderAt?: string | null;
    isFavorite?: boolean;
    /** "Ring as an alarm" (Clock app, Android, ≤ 24 h ahead). */
    alarm?: boolean;
    /** What the AI said, when it was asked on the review screen (kept for the "AI changed" metric and search). */
    aiSuggestedCategoryId?: ID | null;
    keywords?: string[];
  },
): Promise<Note> {
  const note = await mustGet(noteId);
  let reminderNotificationId = note.reminderNotificationId;
  const reminderChanged = input.reminderAt !== undefined && input.reminderAt !== note.reminderAt;
  if (reminderChanged) {
    if (reminderNotificationId) await cancelReminder(reminderNotificationId);
    reminderNotificationId = null;
  }
  let updated = await db.updateNote(noteId, {
    categoryId: input.categoryId,
    categorySource: 'user',
    ...(input.title !== undefined && { title: input.title }),
    ...(input.body !== undefined && { body: input.body }),
    ...(input.reminderAt !== undefined && { reminderAt: input.reminderAt }),
    ...(input.isFavorite !== undefined && { isFavorite: input.isFavorite }),
    ...(input.alarm !== undefined && { alarm: input.alarm }),
    ...(input.aiSuggestedCategoryId !== undefined && { aiSuggestedCategoryId: input.aiSuggestedCategoryId }),
    ...(input.keywords !== undefined && { keywords: input.keywords }),
    reminderNotificationId,
  });
  void indexNote(noteId); // not awaited: saving must never wait for the network
  if (updated.reminderAt && !updated.reminderNotificationId) {
    const id = await scheduleReminder(updated);
    if (id) updated = await db.updateNote(noteId, { reminderNotificationId: id });
  }
  // The Clock app can't move or cancel an alarm it was given, so only send a new or changed one.
  if (updated.alarm && updated.reminderAt && (reminderChanged || !note.alarm)) {
    const when = new Date(updated.reminderAt);
    if (alarmPossible(when)) await setPhoneAlarm(when, updated.title || updated.body);
  }
  // Settings › Add to calendar: create / move / remove the event (never throws).
  const eventId = await syncCalendarEvent(updated, updated.calendarEventId);
  if (eventId !== updated.calendarEventId) updated = await db.updateNote(noteId, { calendarEventId: eventId });
  return updated;
}

export async function discard(noteId: ID): Promise<void> {
  const note = await db.getNote(noteId);
  if (!note) return;
  if (note.reminderNotificationId) await cancelReminder(note.reminderNotificationId);
  if (note.audioUri) await deleteAudio(note.audioUri);
  await deleteCalendarEvent(note.calendarEventId);
  await db.deleteNote(noteId);
}

// ---- deleting from a list, with Undo (06g / 06h / 05c / 05d) ----
// The notes disappear at once and their reminders are cancelled (so none rings for a deleted note). Undo brings
// them back and schedules the reminders again. Audio and calendar events are only removed by finishDelete(),
// which the screen calls when the 10-second Undo bar is gone.

export async function deleteNotes(notes: Note[]): Promise<void> {
  for (const n of notes) {
    if (n.reminderNotificationId) await cancelReminder(n.reminderNotificationId);
    await db.deleteNote(n.id);
  }
}

export async function undeleteNotes(notes: Note[]): Promise<void> {
  await db.restoreNotes(notes.map((n) => n.id));
  for (const n of notes) {
    if (!n.reminderAt || new Date(n.reminderAt).getTime() <= Date.now()) continue;
    const id = await scheduleReminder(n);
    await db.updateNote(n.id, { reminderNotificationId: id });
  }
}

export async function finishDelete(notes: Note[]): Promise<void> {
  for (const n of notes) {
    if (n.audioUri) await deleteAudio(n.audioUri);
    await deleteCalendarEvent(n.calendarEventId);
  }
}

/** Deletes categories (their notes move to Unsorted). Returns what Undo needs. */
export async function deleteCategories(ids: ID[]): Promise<{ id: ID; noteIds: ID[] }[]> {
  const undo: { id: ID; noteIds: ID[] }[] = [];
  for (const id of ids) {
    const notes = await db.getNotesByCategory(id);
    await db.deleteCategory(id);
    undo.push({ id, noteIds: notes.map((n) => n.id) });
  }
  return undo;
}

export async function undeleteCategories(undo: { id: ID; noteIds: ID[] }[]): Promise<void> {
  for (const u of undo) await db.restoreCategory(u.id, u.noteIds);
}

/** Move notes into a category (the "Move matching notes" sheet). Counts as the user's choice. */
export async function moveNotes(ids: ID[], categoryId: ID): Promise<void> {
  for (const id of ids) await db.updateNote(id, { categoryId, categorySource: 'user' });
}

// ---- splitting one recording into several notes ----

// "new note" said out loud between topics. Arabic: نوت جديدة / نوت جديده / نوتة جديدة / ملاحظة جديدة.
const SPLIT_WORD =
  /(?:^|[\s،,.!?؟:;-]+)(?:new note|ne[wx]t note|نوت(?:ه|ة)? جديد(?:ه|ة)|ملاحظ(?:ه|ة) جديد(?:ه|ة))(?=$|[\s،,.!?؟:;-])[\s،,.!?؟:;-]*/gi;

/** The text cut into sentences (at . ! ? ؟ … or a new line), for splitting by hand. */
export function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?؟…])\s+|\n+/)
    .map((p) => p.trim())
    .filter((p) => p.replace(/[\s.،,]/g, '').length > 0);
}

/** The text cut at every spoken "new note". [] when the keyword isn't there (or leaves fewer than 2 pieces). */
export function splitByKeyword(text: string): string[] {
  const parts = text
    .split(SPLIT_WORD)
    .map((p) => p.trim())
    .filter((p) => p.replace(/[\s.،,]/g, '').length > 0);
  return parts.length >= 2 ? parts : [];
}

// Routes pass ids, not text: the pieces wait here between the review screen and /split.
const splits = new Map<ID, { parts: string[]; by: 'keyword' | 'ai' | 'hand' }>();
export const setSplit = (noteId: ID, parts: string[], by: 'keyword' | 'ai' | 'hand') => splits.set(noteId, { parts, by });
export const getSplit = (noteId: ID) => splits.get(noteId) ?? null;

export type SplitItem = { title: string; body: string; categoryId: ID; reminderAt: string | null; alarm?: boolean };

/**
 * Figma 03f "Save N notes": the first piece stays in the recorded note (same id), the others become new
 * voice notes. Each one is organized (category, reminder, calendar) like a normal save. Returns the ids.
 */
export async function saveSplit(noteId: ID, items: SplitItem[]): Promise<ID[]> {
  const original = await mustGet(noteId);
  const ids: ID[] = [];
  for (const [i, item] of items.entries()) {
    const id =
      i === 0
        ? noteId
        : (await db.saveNote({ source: 'voice', status: 'ready', body: item.body, isFavorite: original.isFavorite })).id;
    await organize(id, {
      categoryId: item.categoryId,
      title: item.title,
      body: item.body,
      reminderAt: item.reminderAt,
      alarm: item.alarm ?? false,
    });
    ids.push(id);
  }
  splits.delete(noteId);
  return ids;
}

// ---- search by meaning: embeddings ----

/** What gets embedded: title + body + keywords, cut to the API's limit. */
const embedText = (n: Note): string =>
  [n.title, n.body, n.keywords.join(' ')].filter(Boolean).join('\n').slice(0, EMBED_MAX_CHARS);

/**
 * Make and store one note's meaning fingerprint. NEVER throws: offline or an API error just means the
 * note stays without one, and processQueue() fills it in later. Pending (not yet transcribed) notes are skipped.
 */
export async function indexNote(noteId: ID): Promise<void> {
  try {
    const note = await db.getNote(noteId);
    if (!note || note.status !== 'ready') return;
    const text = embedText(note);
    if (!text.trim()) return;
    const { vectors, model } = await embedTexts([text], 'document');
    if (!vectors[0]) return;
    const latest = await db.getNote(noteId);
    if (!latest || embedText(latest) !== text) return; // edited meanwhile: that edit starts its own indexing
    await db.setEmbedding(noteId, vectors[0], model);
    await db.setSetting(EMBED_MODEL_KEY, model);
  } catch {
    // offline or API error: the offline queue backfills it
  }
}

/**
 * Embed every ready note that has no fingerprint (or one from another model), up to 50 per API call.
 * Stops quietly on any error. Each note is tried once per run, so a failure can't loop forever.
 */
async function backfillEmbeddings(): Promise<void> {
  try {
    let model = (await db.getSetting(EMBED_MODEL_KEY)) ?? '';
    const tried = new Set<ID>();
    for (;;) {
      const batch = (await db.getNotesNeedingEmbedding(model))
        .filter((n) => !tried.has(n.id) && embedText(n).trim())
        .slice(0, EMBED_BATCH);
      if (batch.length === 0) return;
      batch.forEach((n) => tried.add(n.id));
      const res = await embedTexts(batch.map(embedText), 'document');
      for (let i = 0; i < batch.length; i++) {
        if (res.vectors[i]) await db.setEmbedding(batch[i].id, res.vectors[i], res.model);
      }
      if (res.model !== model) {
        model = res.model;
        await db.setSetting(EMBED_MODEL_KEY, model);
      }
    }
  } catch {
    // still offline, or the API is down: try again on the next processQueue()
  }
}

/**
 * Offline queue: finish notes saved while offline. Call on app start and when the network returns.
 * Stops at the first network error (still offline). Notes the user organized are left alone.
 * When everything else is done it also backfills missing embeddings.
 */
let running = false;
export async function processQueue(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const note of await db.getUnfinishedNotes()) {
      try {
        const ready = note.status === 'pending' ? await transcribe(note.id) : note;
        if (ready.categorySource === 'none') {
          const s = await suggest(ready.id);
          const fresh = await mustGet(ready.id);
          if (fresh.categorySource === 'none') {
            await db.updateNote(ready.id, {
              categoryId: s.categoryId,
              categorySource: s.categoryId === UNSORTED_ID ? 'none' : 'ai',
              title: fresh.title || s.title,
            });
          }
        }
      } catch (e) {
        if (e instanceof ApiError && (e.code === 'network' || e.code === 'timeout')) return;
        // Other errors: skip this note, try the next one.
      }
    }
    await backfillEmbeddings();
    if (Platform.OS === 'web') await scheduleMissedWebReminders();
  } finally {
    running = false;
  }
}

/** Web: upcoming reminders the server doesn't have yet (no id) are scheduled now. Never throws. */
async function scheduleMissedWebReminders(): Promise<void> {
  try {
    for (const n of await db.getUpcomingReminders()) {
      if (n.reminderNotificationId) continue;
      const id = await scheduleReminder(n);
      if (!id) return; // offline or notifications off: the rest would fail the same way
      await db.updateNote(n.id, { reminderNotificationId: id });
    }
  } catch {
    // try again next time
  }
}

// ---- helpers ----

async function mustGet(id: ID): Promise<Note> {
  const n = await db.getNote(id);
  if (!n) throw new Error(`Note ${id} not found`);
  return n;
}
