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
import { ApiError, categorizeNote, embedTexts, transcribeAudio } from './api';
import { deleteAudio } from './audio-files';
import * as db from './db';
import { cancelReminder, scheduleReminder } from './reminders-service';
import { UNSORTED_ID, type ID, type Note } from './types';

const EMBED_BATCH = 50; // the API takes 1–50 texts per call
const EMBED_MAX_CHARS = 2000; // the API refuses longer texts
const EMBED_MODEL_KEY = 'embedModel'; // settings key: the model that made the newest fingerprints

/** Step 1 (voice): save the recording right away as a pending note. Then call transcribe(). */
export function captureVoice(audioUri: string): Promise<Note> {
  return db.saveNote({ source: 'voice', status: 'pending', audioUri });
}

/** Step 1 (typed): save the text right away. */
export function captureText(text: string, title = '', isFavorite = false): Promise<Note> {
  return db.saveNote({ source: 'text', status: 'ready', body: text, title, isFavorite });
}

/** Save edits made on the "Edit new note" screen before the user picks a category. */
export async function saveEdits(
  noteId: ID,
  edits: { title?: string; body?: string; isFavorite?: boolean },
): Promise<Note> {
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

export type Suggestion = { categoryId: ID; title: string; reminderAt: string | null };

/** Step 3: ask the AI for a category. Never throws; falls back to Unsorted. Remembers the suggestion. */
export async function suggest(noteId: ID): Promise<Suggestion> {
  const note = await mustGet(noteId);
  const categories = (await db.getCategories()).filter((c) => c.id !== UNSORTED_ID);
  const res = await categorizeNote({
    text: note.body,
    categories: categories.map((c) => c.name),
    corrections: await db.getRecentCorrections(),
  });
  const categoryId = categories.find((c) => c.name === res.category)?.id ?? UNSORTED_ID;
  await db.updateNote(noteId, { aiSuggestedCategoryId: categoryId, keywords: res.keywords });
  return { categoryId, title: res.title, reminderAt: res.reminderAt };
}

/** Step 4: the user confirmed (Save on Organize, or Save on a saved note). */
export async function organize(
  noteId: ID,
  input: { categoryId: ID; title?: string; body?: string; reminderAt?: string | null },
): Promise<Note> {
  const note = await mustGet(noteId);
  let reminderNotificationId = note.reminderNotificationId;
  if (input.reminderAt !== undefined && input.reminderAt !== note.reminderAt) {
    if (reminderNotificationId) await cancelReminder(reminderNotificationId);
    reminderNotificationId = null;
  }
  const updated = await db.updateNote(noteId, {
    categoryId: input.categoryId,
    categorySource: 'user',
    ...(input.title !== undefined && { title: input.title }),
    ...(input.body !== undefined && { body: input.body }),
    ...(input.reminderAt !== undefined && { reminderAt: input.reminderAt }),
    reminderNotificationId,
  });
  void indexNote(noteId); // not awaited: saving must never wait for the network
  if (updated.reminderAt && !updated.reminderNotificationId) {
    const id = await scheduleReminder(updated);
    if (id) return db.updateNote(noteId, { reminderNotificationId: id });
  }
  return updated;
}

export async function discard(noteId: ID): Promise<void> {
  const note = await db.getNote(noteId);
  if (!note) return;
  if (note.reminderNotificationId) await cancelReminder(note.reminderNotificationId);
  if (note.audioUri) await deleteAudio(note.audioUri);
  await db.deleteNote(noteId);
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
  } finally {
    running = false;
  }
}

// ---- helpers ----

async function mustGet(id: ID): Promise<Note> {
  const n = await db.getNote(id);
  if (!n) throw new Error(`Note ${id} not found`);
  return n;
}