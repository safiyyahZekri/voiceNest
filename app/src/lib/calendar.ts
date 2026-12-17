// "Add to calendar": puts a note's reminder into the calendar the user chose in Settings (Google, Samsung…),
// so it also shows in their own calendar app. Events get no alert of their own: VoiceNest's notification is
// the reminder. Uses expo-calendar's legacy API, which works in Expo Go (the newer API is a stub there).
// Docs checked: node_modules/expo-calendar (SDK 58), build/legacy/Calendar.d.ts.
import * as Calendar from 'expo-calendar/legacy';
import { Platform } from 'react-native';
import { getSettings } from './settings';
import type { Note } from './types';

export type WritableCalendar = { id: string; title: string; account: string };

/** Asks for calendar access (Android shows its own dialog the first time). */
export async function requestCalendarAccess(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const current = await Calendar.getCalendarPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await Calendar.requestCalendarPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Calendars the app may add events to, grouped by account name. Empty without permission. */
export async function getWritableCalendars(): Promise<WritableCalendar[]> {
  try {
    const all = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    return all
      .filter((c) => c.allowsModifications && c.isVisible !== false)
      .map((c) => ({
        id: c.id,
        title: c.title || 'Calendar',
        account: c.source?.name || c.ownerAccount || 'On this phone',
      }))
      .sort((a, b) => a.account.localeCompare(b.account) || a.title.localeCompare(b.title));
  } catch {
    return [];
  }
}

const titleOf = (n: Note) => n.title.trim() || n.body.trim().split('\n')[0].slice(0, 60) || 'VoiceNest reminder';

/**
 * Adds (or moves) the note's event. Returns the event id, or null when calendar is off, there is no reminder,
 * or anything fails (never throws: a calendar problem must not stop a save).
 */
export async function syncCalendarEvent(note: Note, existingEventId: string | null): Promise<string | null> {
  const choice = getSettings().calendar;
  try {
    if (!choice || !note.reminderAt) {
      if (existingEventId) await Calendar.deleteEventAsync(existingEventId).catch(() => {});
      return null;
    }
    if (!(await Calendar.getCalendarPermissionsAsync()).granted) return existingEventId;
    const startDate = new Date(note.reminderAt);
    const details = {
      title: titleOf(note),
      notes: note.body.slice(0, 500),
      startDate,
      endDate: new Date(startDate.getTime() + 15 * 60000),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      alarms: [], // VoiceNest's own notification is the reminder
    };
    if (existingEventId) {
      try {
        await Calendar.updateEventAsync(existingEventId, details);
        return existingEventId;
      } catch {
        // deleted in the calendar app: create a new one
      }
    }
    return await Calendar.createEventAsync(choice.id, details);
  } catch {
    return existingEventId;
  }
}

export async function deleteCalendarEvent(eventId: string | null): Promise<void> {
  if (!eventId) return;
  try {
    await Calendar.deleteEventAsync(eventId);
  } catch {
    // already gone
  }
}
