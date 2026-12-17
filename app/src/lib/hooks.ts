// Read hooks for screens. They re-read automatically whenever the database changes.
// Screens read through these and write through notes-service.ts / db category functions.
import { useEffect, useState } from 'react';
import * as db from './db';
import type { Category, CategoryWithCount, ID, Note } from './types';

function useQuery<T>(load: () => Promise<T>, deps: unknown[]): { data: T | undefined; loading: boolean } {
  const [state, setState] = useState<{ data: T | undefined; loading: boolean }>({ data: undefined, loading: true });
  useEffect(() => {
    let alive = true;
    const run = () =>
      load().then(
        (data) => alive && setState({ data, loading: false }),
        () => alive && setState((s) => ({ ...s, loading: false })),
      );
    run();
    const unsubscribe = db.subscribe(run);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

export const useCategories = () => useQuery<CategoryWithCount[]>(db.getCategories, []);
export const useCategory = (id: ID) => useQuery<Category | null>(() => db.getCategory(id), [id]);
export const useNotesByCategory = (categoryId: ID) => useQuery<Note[]>(() => db.getNotesByCategory(categoryId), [categoryId]);
export const useNote = (id: ID) => useQuery<Note | null>(() => db.getNote(id), [id]);
export const useSearch = (query: string) => useQuery<Note[]>(() => db.searchNotes(query), [query]);
/** Starred notes, newest first (Favourites screen). */
export const useFavorites = () => useQuery<Note[]>(db.getFavoriteNotes, []);
/** Voice notes still waiting to be transcribed (the "waiting for internet" card on Home). */
export const usePendingNotes = () => useQuery<Note[]>(db.getPendingNotes, []);
/** Reminders still ahead, soonest first (Next reminders, 09). */
export const useUpcomingReminders = () => useQuery<Note[]>(db.getUpcomingReminders, []);
