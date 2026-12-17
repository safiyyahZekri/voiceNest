// Repository layer: the ONLY code that touches storage. Owner: Person A.
//
// expo-sqlite version. Every exported function keeps the signature of the Step 0 fake,
// plus getSetting / setSetting. Screens never import this directly: they use hooks.ts (reads)
// and services (writes).
import { randomUUID } from 'expo-crypto';
import * as SQLite from 'expo-sqlite';
import { normalize } from './normalize';
import {
  UNSORTED_ID,
  UNSORTED_NAME,
  type Category,
  type CategoryWithCount,
  type CategorySource,
  type Correction,
  type ID,
  type NewNote,
  type Note,
  type NotePatch,
  type NoteStatus,
  type SyncFields,
} from './types';

export const newId = (): ID => randomUUID();
const now = () => new Date().toISOString();
const sync = (id: ID = newId(), at = now()): SyncFields => ({
  id,
  ownerId: 'local',
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
});

// ---- change notifications (hooks.ts re-reads when this fires) ----
const listeners = new Set<() => void>();
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const changed = () => listeners.forEach((l) => l());

// ---- connection + migrations ----
const DB_NAME = 'voicenest.db';
const DEFAULT_CATEGORIES = ['University', 'Personal', 'Work', 'Ideas', 'Errands', 'Family'];

/**
 * Numbered migrations. NEVER edit an old one after it has shipped: add a new entry at the end.
 * Migration N runs once, inside a transaction, when schema_version < N.
 */
const MIGRATIONS: ((db: SQLite.SQLiteDatabase) => Promise<void>)[] = [
  // 1: first schema + seed
  async (db) => {
    await db.execAsync(`
      CREATE TABLE categories (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL DEFAULT 'local',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        name TEXT NOT NULL,
        is_system INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE notes (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL DEFAULT 'local',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT,
        title TEXT NOT NULL DEFAULT '',
        body TEXT NOT NULL DEFAULT '',
        category_id TEXT NOT NULL,
        category_source TEXT NOT NULL DEFAULT 'none',
        ai_suggested_category_id TEXT,
        source TEXT NOT NULL DEFAULT 'text',
        status TEXT NOT NULL DEFAULT 'ready',
        audio_uri TEXT,
        reminder_at TEXT,
        reminder_notification_id TEXT,
        keywords TEXT NOT NULL DEFAULT '[]',
        search_text TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX idx_notes_category ON notes (category_id, deleted_at);
      CREATE INDEX idx_notes_created ON notes (created_at);
    `);
    const at = now();
    const insert = `INSERT INTO categories (id, owner_id, created_at, updated_at, deleted_at, name, is_system) VALUES (?, 'local', ?, ?, NULL, ?, ?)`;
    await db.runAsync(insert, UNSORTED_ID, at, at, UNSORTED_NAME, 1);
    for (const name of DEFAULT_CATEGORIES) await db.runAsync(insert, newId(), at, at, name, 0);
  },
  // 2: tiny key-value settings (onboarding flag etc.)
  async (db) => {
    await db.execAsync(`CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`);
  },
  // 3: favourites (a flag, not a category) + search by meaning (embedding = JSON array of numbers)
  async (db) => {
    await db.execAsync(`
      ALTER TABLE notes ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE notes ADD COLUMN embedding TEXT;
      ALTER TABLE notes ADD COLUMN embedding_model TEXT;
    `);
  },
  // 4 (round 3): the phone-calendar event made for a reminder, and "ring as an alarm"
  async (db) => {
    await db.execAsync(`
      ALTER TABLE notes ADD COLUMN calendar_event_id TEXT;
      ALTER TABLE notes ADD COLUMN alarm INTEGER NOT NULL DEFAULT 0;
    `);
  },
];

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL);`);
  const row = await db.getFirstAsync<{ version: number }>('SELECT version FROM schema_version LIMIT 1');
  if (!row) await db.runAsync('INSERT INTO schema_version (version) VALUES (0)');
  const current = row?.version ?? 0;
  for (let v = current + 1; v <= MIGRATIONS.length; v++) {
    await db.withTransactionAsync(async () => {
      await MIGRATIONS[v - 1](db);
      await db.runAsync('UPDATE schema_version SET version = ?', v);
    });
  }
  // Safety net: Unsorted must always exist, even if something went wrong earlier.
  const at = now();
  await db.runAsync(
    `INSERT OR IGNORE INTO categories (id, owner_id, created_at, updated_at, deleted_at, name, is_system) VALUES (?, 'local', ?, ?, NULL, ?, 1)`,
    UNSORTED_ID,
    at,
    at,
    UNSORTED_NAME,
  );
}

let opening: Promise<SQLite.SQLiteDatabase> | null = null;
function database(): Promise<SQLite.SQLiteDatabase> {
  if (!opening) {
    opening = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await migrate(db);
      return db;
    })();
    opening.catch(() => {
      opening = null; // allow a retry on the next call
    });
  }
  return opening;
}

/** Call once at app start (root _layout). Creates tables, runs migrations, seeds defaults. Safe to call twice. */
export async function init(): Promise<void> {
  await database();
  changed();
}

// ---- row mapping ----
type CategoryRow = {
  id: string;
  owner_id: 'local';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  name: string;
  is_system: number;
};
type NoteRow = {
  id: string;
  owner_id: 'local';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  title: string;
  body: string;
  category_id: string;
  category_source: string;
  ai_suggested_category_id: string | null;
  source: string;
  status: string;
  audio_uri: string | null;
  reminder_at: string | null;
  reminder_notification_id: string | null;
  keywords: string;
  is_favorite: number; // 0 or 1
  calendar_event_id: string | null;
  alarm: number; // 0 or 1
};

const toCategory = (r: CategoryRow): Category => ({
  id: r.id,
  ownerId: 'local',
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
  name: r.name,
  isSystem: r.is_system === 1,
});

function parseKeywords(json: string): string[] {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) ? v.filter((k): k is string => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

const toNote = (r: NoteRow): Note => ({
  id: r.id,
  ownerId: 'local',
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at,
  title: r.title,
  body: r.body,
  categoryId: r.category_id,
  categorySource: r.category_source as CategorySource,
  aiSuggestedCategoryId: r.ai_suggested_category_id,
  source: r.source as Note['source'],
  status: r.status as NoteStatus,
  audioUri: r.audio_uri,
  reminderAt: r.reminder_at,
  reminderNotificationId: r.reminder_notification_id,
  keywords: parseKeywords(r.keywords),
  isFavorite: r.is_favorite === 1,
  calendarEventId: r.calendar_event_id,
  alarm: r.alarm === 1,
});

function blankNote(): Omit<Note, keyof SyncFields> {
  return {
    title: '',
    body: '',
    categoryId: UNSORTED_ID,
    categorySource: 'none',
    aiSuggestedCategoryId: null,
    source: 'text',
    status: 'ready',
    audioUri: null,
    reminderAt: null,
    reminderNotificationId: null,
    keywords: [],
    isFavorite: false,
    calendarEventId: null,
    alarm: false,
  };
}

/** Drops keys whose value is undefined, so `{ title: undefined }` means "no change", not "erase". */
function defined<T extends object>(obj: T): T {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;
}

// Columns of NoteRow. We never use SELECT * for notes: it would also load `embedding` (thousands of
// numbers per note) and `search_text` on every list read. Embeddings are read only by getEmbeddings().
const NOTE_COLS = `id, owner_id, created_at, updated_at, deleted_at, title, body, category_id, category_source,
  ai_suggested_category_id, source, status, audio_uri, reminder_at, reminder_notification_id, keywords, is_favorite,
  calendar_event_id, alarm`;

const searchTextOf = (n: Pick<Note, 'title' | 'body' | 'keywords'>) => normalize(`${n.title} ${n.body} ${n.keywords.join(' ')}`);

async function readNote(db: SQLite.SQLiteDatabase, id: ID, includeDeleted = false): Promise<Note | null> {
  const row = await db.getFirstAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE id = ? ${includeDeleted ? '' : 'AND deleted_at IS NULL'}`,
    id,
  );
  return row ? toNote(row) : null;
}

async function writeNote(db: SQLite.SQLiteDatabase, n: Note): Promise<void> {
  await db.runAsync(
    `UPDATE notes SET updated_at = ?, deleted_at = ?, title = ?, body = ?, category_id = ?, category_source = ?,
       ai_suggested_category_id = ?, source = ?, status = ?, audio_uri = ?, reminder_at = ?,
       reminder_notification_id = ?, keywords = ?, search_text = ?, is_favorite = ?, calendar_event_id = ?,
       alarm = ? WHERE id = ?`,
    n.updatedAt,
    n.deletedAt,
    n.title,
    n.body,
    n.categoryId,
    n.categorySource,
    n.aiSuggestedCategoryId,
    n.source,
    n.status,
    n.audioUri,
    n.reminderAt,
    n.reminderNotificationId,
    JSON.stringify(n.keywords),
    searchTextOf(n),
    n.isFavorite ? 1 : 0,
    n.calendarEventId,
    n.alarm ? 1 : 0,
    n.id,
  );
}

// ---- categories ----

/**
 * Round 3 order: categories with notes first, the one whose notes changed most recently on top;
 * empty ones at the bottom, A–Z. Unsorted is sorted like the others.
 */
export async function getCategories(): Promise<CategoryWithCount[]> {
  const db = await database();
  const rows = await db.getAllAsync<CategoryRow & { note_count: number; last_change: string | null }>(
    `SELECT c.*, COUNT(n.id) AS note_count, MAX(n.updated_at) AS last_change
       FROM categories c
       LEFT JOIN notes n ON n.category_id = c.id AND n.deleted_at IS NULL
      WHERE c.deleted_at IS NULL
      GROUP BY c.id`,
  );
  return rows
    .sort((a, b) => {
      if (a.note_count > 0 !== b.note_count > 0) return a.note_count > 0 ? -1 : 1;
      if (a.note_count > 0) return (b.last_change ?? '').localeCompare(a.last_change ?? '');
      return a.name.localeCompare(b.name);
    })
    .map(({ last_change: _, ...r }) => ({ ...toCategory(r), noteCount: r.note_count }));
}

export async function getCategory(id: ID): Promise<Category | null> {
  const db = await database();
  const row = await db.getFirstAsync<CategoryRow>('SELECT * FROM categories WHERE id = ? AND deleted_at IS NULL', id);
  return row ? toCategory(row) : null;
}

async function nameTaken(db: SQLite.SQLiteDatabase, name: string, exceptId?: ID): Promise<boolean> {
  const rows = await db.getAllAsync<{ id: string; name: string }>('SELECT id, name FROM categories WHERE deleted_at IS NULL');
  const target = normalize(name);
  return rows.some((r) => r.id !== exceptId && normalize(r.name) === target);
}

/** Throws if the name is empty or already used (case-insensitive). */
export async function addCategory(name: string): Promise<Category> {
  const db = await database();
  const clean = name.trim();
  if (!clean) throw new Error('Category name is empty');
  if (await nameTaken(db, clean)) throw new Error('Category already exists');
  const c: Category = { ...sync(), name: clean, isSystem: false };
  await db.runAsync(
    `INSERT INTO categories (id, owner_id, created_at, updated_at, deleted_at, name, is_system) VALUES (?, 'local', ?, ?, NULL, ?, 0)`,
    c.id,
    c.createdAt,
    c.updatedAt,
    c.name,
  );
  changed();
  return c;
}

/** Throws for Unsorted or a duplicate name. */
export async function renameCategory(id: ID, name: string): Promise<void> {
  const db = await database();
  const clean = name.trim();
  if (id === UNSORTED_ID) throw new Error('Unsorted cannot be renamed');
  if (!clean) throw new Error('Category name is empty');
  if (await nameTaken(db, clean, id)) throw new Error('Category already exists');
  await db.runAsync('UPDATE categories SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', clean, now(), id);
  changed();
}

/** Soft-deletes the category; its notes move to Unsorted. Throws for Unsorted. */
export async function deleteCategory(id: ID): Promise<void> {
  if (id === UNSORTED_ID) throw new Error('Unsorted cannot be deleted');
  const db = await database();
  const at = now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE categories SET deleted_at = ?, updated_at = ? WHERE id = ?', at, at, id);
    await db.runAsync(
      `UPDATE notes SET category_id = ?, category_source = 'user', updated_at = ? WHERE category_id = ?`,
      UNSORTED_ID,
      at,
      id,
    );
  });
  changed();
}

/** Undo for deleteCategory: brings the category back and moves the given notes back into it. */
export async function restoreCategory(id: ID, noteIds: ID[]): Promise<void> {
  const db = await database();
  const at = now();
  await db.withTransactionAsync(async () => {
    await db.runAsync('UPDATE categories SET deleted_at = NULL, updated_at = ? WHERE id = ?', at, id);
    for (const n of noteIds) await db.runAsync('UPDATE notes SET category_id = ?, updated_at = ? WHERE id = ?', id, at, n);
  });
  changed();
}

// ---- notes ----

/** Newest first. */
export async function getNotesByCategory(categoryId: ID): Promise<Note[]> {
  const db = await database();
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE category_id = ? AND deleted_at IS NULL ORDER BY created_at DESC`,
    categoryId,
  );
  return rows.map(toNote);
}

export async function getNote(id: ID): Promise<Note | null> {
  const db = await database();
  return readNote(db, id);
}

/**
 * Creates the note, or returns the existing one if `id` was already saved.
 * Retries pass the same id, so they never create duplicates.
 */
export async function saveNote(input: NewNote): Promise<Note> {
  const db = await database();
  if (input.id) {
    const existing = await readNote(db, input.id, true);
    if (existing) return existing;
  }
  const note: Note = { ...blankNote(), ...defined(input), ...sync(input.id) };
  await db.runAsync(
    `INSERT OR IGNORE INTO notes (id, owner_id, created_at, updated_at, deleted_at, category_id) VALUES (?, 'local', ?, ?, NULL, ?)`,
    note.id,
    note.createdAt,
    note.updatedAt,
    note.categoryId,
  );
  await writeNote(db, note);
  changed();
  return note;
}

export async function updateNote(id: ID, patch: NotePatch): Promise<Note> {
  const db = await database();
  const existing = await readNote(db, id, true);
  if (!existing) throw new Error(`Note ${id} not found`);
  const updated: Note = { ...existing, ...defined(patch), updatedAt: now() };
  // The meaning fingerprint is made from title + body + keywords: if any changed, it is stale.
  const textChanged =
    updated.title !== existing.title ||
    updated.body !== existing.body ||
    JSON.stringify(updated.keywords) !== JSON.stringify(existing.keywords);
  await db.withTransactionAsync(async () => {
    await writeNote(db, updated);
    if (textChanged) await db.runAsync('UPDATE notes SET embedding = NULL, embedding_model = NULL WHERE id = ?', id);
  });
  changed();
  return updated;
}

export async function deleteNote(id: ID): Promise<void> {
  const db = await database();
  const at = now();
  await db.runAsync('UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?', at, at, id);
  changed();
}

/** Undo for deleteNote: the notes come back as they were. */
export async function restoreNotes(ids: ID[]): Promise<void> {
  const db = await database();
  const at = now();
  await db.withTransactionAsync(async () => {
    for (const id of ids) await db.runAsync('UPDATE notes SET deleted_at = NULL, updated_at = ? WHERE id = ?', at, id);
  });
  changed();
}

/** Arabic-aware: matches title, body or keywords after normalize(). Newest first. */
export async function searchNotes(query: string): Promise<Note[]> {
  const q = normalize(query);
  if (!q) return [];
  const db = await database();
  const like = `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE deleted_at IS NULL AND search_text LIKE ? ESCAPE '\\' ORDER BY created_at DESC`,
    like,
  );
  return rows.map(toNote);
}

/** Notes whose reminder is still ahead, soonest first (the Next reminders screen and its count in the nest menu). */
export async function getUpcomingReminders(): Promise<Note[]> {
  const db = await database();
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE deleted_at IS NULL AND reminder_at IS NOT NULL AND reminder_at > ? ORDER BY reminder_at ASC`,
    new Date().toISOString(),
  );
  return rows.map(toNote);
}

/** Notes the offline queue still has to finish: untranscribed, or never categorized. Oldest first. */
export async function getUnfinishedNotes(): Promise<Note[]> {
  const db = await database();
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE deleted_at IS NULL AND (status = 'pending' OR category_source = 'none') ORDER BY created_at ASC`,
  );
  return rows.map(toNote);
}

/** Most recent notes where the user overrode the AI, as few-shot examples for /categorize. */
export async function getRecentCorrections(limit = 5): Promise<Correction[]> {
  const db = await database();
  const rows = await db.getAllAsync<{ body: string; name: string | null }>(
    `SELECT n.body AS body, c.name AS name
       FROM notes n
       LEFT JOIN categories c ON c.id = n.category_id
      WHERE n.deleted_at IS NULL
        AND n.ai_suggested_category_id IS NOT NULL
        AND n.ai_suggested_category_id <> n.category_id
      ORDER BY n.updated_at DESC
      LIMIT ?`,
    limit,
  );
  return rows.map((r) => ({ text: r.body.slice(0, 300), category: r.name ?? UNSORTED_NAME }));
}

/** Voice notes still waiting to be transcribed (shown on Home). Oldest first. */
export async function getPendingNotes(): Promise<Note[]> {
  const db = await database();
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE deleted_at IS NULL AND status = 'pending' ORDER BY created_at ASC`,
  );
  return rows.map(toNote);
}

// ---- favourites + search by meaning (round 2) ----

/** Starred notes, newest first. To star or unstar a note: updateNote(id, { isFavorite }). */
export async function getFavoriteNotes(): Promise<Note[]> {
  const db = await database();
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes WHERE is_favorite = 1 AND deleted_at IS NULL ORDER BY created_at DESC`,
  );
  return rows.map(toNote);
}

/** Stores a note's meaning fingerprint and the model that made it. No changed(): it is not visible in the UI. */
export async function setEmbedding(id: ID, vector: number[], model: string): Promise<void> {
  const db = await database();
  await db.runAsync('UPDATE notes SET embedding = ?, embedding_model = ? WHERE id = ?', JSON.stringify(vector), model, id);
}

function parseVector(json: string): number[] | null {
  try {
    const v = JSON.parse(json);
    return Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'number') ? v : null;
  } catch {
    return null;
  }
}

/** Every live note's fingerprint, for comparing against a search on the phone. */
export async function getEmbeddings(): Promise<{ id: ID; vector: number[]; model: string }[]> {
  const db = await database();
  const rows = await db.getAllAsync<{ id: string; embedding: string; embedding_model: string }>(
    `SELECT id, embedding, embedding_model FROM notes
      WHERE deleted_at IS NULL AND embedding IS NOT NULL AND embedding_model IS NOT NULL`,
  );
  const out: { id: ID; vector: number[]; model: string }[] = [];
  for (const r of rows) {
    const vector = parseVector(r.embedding);
    if (vector) out.push({ id: r.id, vector, model: r.embedding_model });
  }
  return out;
}

/** Ready notes with no fingerprint yet, or one made by another model (the offline queue fills them in). Oldest first. */
export async function getNotesNeedingEmbedding(model: string): Promise<Note[]> {
  const db = await database();
  const rows = await db.getAllAsync<NoteRow>(
    `SELECT ${NOTE_COLS} FROM notes
      WHERE deleted_at IS NULL AND status = 'ready'
        AND (embedding IS NULL OR embedding_model IS NULL OR embedding_model <> ?)
      ORDER BY created_at ASC`,
    model,
  );
  return rows.map(toNote);
}

// ---- settings (tiny key-value store; Person C uses it for onboarding) ----

/** Returns null if the key was never set. */
export async function getSetting(key: string): Promise<string | null> {
  const db = await database();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', key);
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await database();
  await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key, value);
}
