// Sample data + a tiny in-memory store so the prototype is clickable end to end.
// Later this gets replaced by expo-sqlite (same shape: uuid ids, createdAt, updatedAt, deletedAt).
import { useSyncExternalStore } from 'react';

export type Category = { id: string; name: string };
export type Note = {
  id: string;
  title: string;
  body: string;
  categoryId: string;
  createdAt: string; // ISO
  fromVoice: boolean;
  reminder?: string; // label like "Tomorrow · 9:00 AM"
};

export const categories: Category[] = [
  { id: 'university', name: 'University' },
  { id: 'personal', name: 'Personal' },
  { id: 'work', name: 'Work' },
  { id: 'ideas', name: 'Ideas' },
  { id: 'errands', name: 'Errands' },
  { id: 'family', name: 'Family' },
];

let notes: Note[] = [
  {
    id: 'n1',
    title: 'Lecture review',
    body:
      'Review my lecture notes tomorrow at 9 am.\n\nLeave a little space to think before the day begins.\n\nBring a notebook and write down one thing worth keeping.',
    categoryId: 'university',
    createdAt: '2026-11-14T09:00:00Z',
    fromVoice: true,
  },
  {
    id: 'n2',
    title: 'Study group meeting',
    body: 'عندي meeting مع التيم بكرة الساعة 10',
    categoryId: 'university',
    createdAt: '2026-11-13T18:00:00Z',
    fromVoice: true,
  },
  {
    id: 'n3',
    title: 'Assignment plan',
    body: 'Outline the research paper before Monday.',
    categoryId: 'university',
    createdAt: '2026-11-12T12:00:00Z',
    fromVoice: true,
  },
  {
    id: 'n4',
    title: 'Project meeting',
    body: 'Plan the project meeting agenda.',
    categoryId: 'work',
    createdAt: '2026-11-14T15:00:00Z',
    fromVoice: false,
  },
  {
    id: 'n5',
    title: 'Team meeting',
    body: 'Share the meeting notes with the team.',
    categoryId: 'work',
    createdAt: '2026-11-12T10:00:00Z',
    fromVoice: true,
  },
];

// The note currently being captured (between recording and save).
export const SAMPLE_TRANSCRIPT = notes[0].body;
let draft: { title: string; body: string; fromVoice: boolean } = {
  title: 'Lecture review',
  body: SAMPLE_TRANSCRIPT,
  fromVoice: true,
};

const listeners = new Set<() => void>();
let version = 0;
const emit = () => {
  version++;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore() {
  useSyncExternalStore(subscribe, () => version);
  return { notes, categories, draft };
}

export function setDraft(d: Partial<typeof draft>) {
  draft = { ...draft, ...d };
  emit();
}

export function saveDraft(categoryId: string, reminder?: string) {
  notes = [
    {
      id: `n${Date.now()}`,
      title: draft.title || 'Untitled note',
      body: draft.body,
      categoryId,
      createdAt: new Date().toISOString(),
      fromVoice: draft.fromVoice,
      reminder,
    },
    ...notes,
  ];
  emit();
}

export function updateNote(id: string, patch: Partial<Note>) {
  notes = notes.map((n) => (n.id === id ? { ...n, ...patch } : n));
  emit();
}

export const notesIn = (categoryId: string) => notes.filter((n) => n.categoryId === categoryId);
export const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? id;

export function search(q: string) {
  const s = q.trim().toLowerCase();
  if (!s) return [];
  return notes.filter((n) => n.title.toLowerCase().includes(s) || n.body.toLowerCase().includes(s));
}

// Fake "AI" suggestion until /api/categorize is wired in.
export function suggestCategory(text: string) {
  const t = text.toLowerCase();
  if (/lecture|exam|assignment|study|محاضر|امتحان/.test(t)) return 'university';
  if (/meeting|client|report|شغل/.test(t)) return 'work';
  if (/buy|pharmacy|groceries|اشتري/.test(t)) return 'errands';
  return 'personal';
}

export function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// Onboarding flag (in memory for now; later AsyncStorage/SQLite).
export const onboarding = { done: false, typingOnly: false };
