// Local reminders. Owner: Person D.
// STEP 0 VERSION: does nothing. Later: expo-notifications (local only, works in Expo Go on Android).
import type { Note } from './types';

/** Schedules a notification at note.reminderAt. Returns its id, or null if not scheduled (past time, no permission). */
export async function scheduleReminder(_note: Note): Promise<string | null> {
  // TODO(D): ask notification permission, scheduleNotificationAsync with a date trigger, title = note title.
  return null;
}

export async function cancelReminder(_notificationId: string): Promise<void> {
  // TODO(D): cancelScheduledNotificationAsync
}
