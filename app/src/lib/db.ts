// Repository layer: the ONLY code that touches storage. Owner: Person A.
//
// STEP 0 VERSION: in memory (resets on reload). Person A replaces the internals with expo-sqlite
// (tables, schema_version + migrations, seed) and keeps every exported signature identical.
// Screens never import this directly: they use hooks.ts (reads) and services (writes).
import { randomUUID } from 'expo-crypto';
import { normalize } from './normalize';
import {
  UNSORTED_ID,
  UNSORTED_NAME,
  type Category,
  type CategoryWithCount,
  type Correction,
  type ID,
  type NewNote,
  type Note,
  type NotePatch,
  type SyncFields,
} from './types';

export const newId = (): ID => randomUUID();
const now = () => new Date().toISOString();
const sync = (id: ID = newId(), at = now()): SyncFields => ({ id, ownerId: 'local', createdAt: at, updatedAt: at, deletedAt: null });

// ---- change notifications (hooks.ts re-reads when this fires) ----
const listeners = new Set<() => void>();
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const changed = () => listeners.forEach((l) => l());

// ---- fake tables ----
let categories: Category[] = [];
let notes: Note[] = [];
let ready = false;

/** Call once at app start (root _layout). Creates tables, runs migrations, seeds defaults. Safe to call twice. */
export async function init(): Promise<void> {
  if (ready) return;
  ready = true;
  categories = [
    { ...sync(UNSORTED_ID), name: UNSORTED_NAME, isSystem: true },
    ...['University', 'Personal', 'Work', 'Ideas', 'Errands', 'Family'].map((name) => ({ ...sync(), name, isSystem: false })),
  ];
  // TODO(A): drop the sample notes once real capture works.
  const cat = (name: string) => categories.find((c) => c.name === name)!.id;
  notes = [
    sample('Lecture review', 'Review my lecture notes tomorrow at 9 am.', cat('University'), '2026-11-14T09:00:00Z'),
    sample('Study group meeting', 'عندي meeting مع التيم بكرة الساعة 10', cat('University'), '2026-11-13T18:00:00Z'),
    sample('Project meeting', 'Plan the project meeting agenda.', cat('Work'), '2026-11-14T15:00:00Z'),
  ];
  changed();
}
function sample(title: string, body: string, categoryId: ID, at: string): Note {
  return { ...blankNote(), ...sync(newId(), at), title, body, categoryId, categorySource: 'user', status: 'ready' };
}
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
  };
}

const live = <T extends SyncFields>(rows: T[]) => rows.filter((r) => r.deletedAt === null);
const newestFirst = (a: Note, b: Note) => b.createdAt.localeCompare(a.createdAt);

// ---- categories ----

/** Unsorted first, then the rest by name. */
export async function getCategories(): Promise<CategoryWithCount[]> {
  const counts = new Map<ID, number>();
  live(notes).forEach((n) => counts.set(n.categoryId, (counts.get(n.categoryId) ?? 0) + 1));
  return live(categories)
    .sort((a, b) => Number(b.isSystem) - Number(a.isSystem) || a.name.localeCompare(b.name))
    .map((c) => ({ ...c, noteCount: counts.get(c.id) ?? 0 }));
}

export async function getCategory(id: ID): Promise<Category | null> {
  return live(categories).find((c) => c.id === id) ?? null;
}

/** Throws if the name is empty or already used (case-insensitive). */
export async function addCategory(name: string): Promise<Category> {
  const clean = name.trim();
  if (!clean) throw new Error('Category name is empty');
  if (live(categories).some((c) => normalize(c.name) === normalize(clean))) throw new Error('Category already exists');
  const c: Category = { ...sync(), name: clean, isSystem: false };
  categories = [...categories, c];
  changed();
  return c;
}

/** Throws for Unsorted or a duplicate name. */
export async function renameCategory(id: ID, name: string): Promise<void> {
  const clean = name.trim();
  if (id === UNSORTED_ID) throw new Error('Unsorted cannot be renamed');
  if (!clean) throw new Error('Category name is empty');
  if (live(categories).some((c) => c.id !== id && normalize(c.name) === normalize(clean))) throw new Error('Category already exists');
  categories = categories.map((c) => (c.id === id ? { ...c, name: clean, updatedAt: now() } : c));
  changed();
}

/** Soft-deletes the category; its notes move to Unsorted. Throws for Unsorted. */
export async function deleteCategory(id: ID): Promise<void> {
  if (id === UNSORTED_ID) throw new Error('Unsorted cannot be deleted');
  const at = now();
  categories = categories.map((c) => (c.id === id ? { ...c, deletedAt: at, updatedAt: at } : c));
  notes = notes.map((n) => (n.categoryId === id ? { ...n, categoryId: UNSORTED_ID, categorySource: 'none', updatedAt: at } : n));
  changed();
}

// ---- notes ----

/** Newest first. */
export async function getNotesByCategory(categoryId: ID): Promise<Note[]> {
  return live(notes).filter((n) => n.categoryId === categoryId).sort(newestFirst);
}

export async function getNote(id: ID): Promise<Note | null> {
  return live(notes).find((n) => n.id === id) ?? null;
}

/**
 * Creates the note, or returns the existing one if `id` was already saved.
 * Retries pass the same id, so they never create duplicates.
 */
export async function saveNote(input: NewNote): Promise<Note> {
  const existing = input.id ? notes.find((n) => n.id === input.id) : undefined;
  if (existing) return existing;
  const note: Note = { ...blankNote(), ...input, ...sync(input.id) };
  notes = [note, ...notes];
  changed();
  return note;
}

export async function updateNote(id: ID, patch: NotePatch): Promise<Note> {
  let updated: Note | undefined;
  notes = notes.map((n) => (n.id === id ? (updated = { ...n, ...patch, updatedAt: now() }) : n));
  if (!updated) throw new Error(`Note ${id} not found`);
  changed();
  return updated;
}

export async function deleteNote(id: ID): Promise<void> {
  const at = now();
  notes = notes.map((n) => (n.id === id ? { ...n, deletedAt: at, updatedAt: at } : n));
  changed();
}

/** Arabic-aware: matches title, body or keywords after normalize(). Newest first. */
export async function searchNotes(query: string): Promise<Note[]> {
  const q = normalize(query);
  if (!q) return [];
  return live(notes)
    .filter((n) => normalize(`${n.title} ${n.body} ${n.keywords.join(' ')}`).includes(q))
    .sort(newestFirst);
}

/** Notes the offline queue still has to finish: untranscribed, or never categorized. Oldest first. */
export async function getUnfinishedNotes(): Promise<Note[]> {
  return live(notes)
    .filter((n) => n.status === 'pending' || n.categorySource === 'none')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Most recent notes where the user overrode the AI, as few-shot examples for /categorize. */
export async function getRecentCorrections(limit = 5): Promise<Correction[]> {
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return live(notes)
    .filter((n) => n.aiSuggestedCategoryId !== null && n.aiSuggestedCategoryId !== n.categoryId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, limit)
    .map((n) => ({ text: n.body.slice(0, 300), category: names.get(n.categoryId) ?? UNSORTED_NAME }));
}
