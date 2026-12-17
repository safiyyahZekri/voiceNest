// Local reminders. Owner: Person D.
// expo-notifications, LOCAL notifications only (these work in Expo Go on Android; push does not).
// Docs checked: https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
// Round 3 (Figma 16): every reminder has two buttons, "Remind me in N min" (Settings › Snooze) and "Done".
// Snooze schedules a one-off repeat without changing the note's saved reminder time, and Home shows
// "<title> snoozed until 5:42 PM" (01d). Done just clears the notification.
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { getNote, updateNote } from './db';
import { getSettings, useSettings } from './settings';
import type { Note } from './types';

const CHANNEL_ID = 'reminders';
const CATEGORY_ID = 'reminder'; // the Snooze / Done buttons
const SNOOZE = 'snooze';
const DONE = 'done';
const supported = Platform.OS !== 'web';

// Show reminders even while the app is open (runs once, when this module is first imported).
if (supported) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Android 8+ needs a channel, and Android 13+ only shows the permission prompt after one exists. */
async function ensureChannel() {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Reminders',
    // False alarm: AndroidImportance is re-exported via `export *`, which eslint-plugin-import can't follow (tsc checks it).
    // eslint-disable-next-line import/namespace
    importance: Notifications.AndroidImportance.HIGH,
  });
}

/** Registers the two buttons. Button titles are read when a notification shows, so this also renames them. */
async function ensureCategory(minutes = getSettings().snoozeMinutes) {
  try {
    await Notifications.setNotificationCategoryAsync(CATEGORY_ID, [
      { identifier: SNOOZE, buttonTitle: `Remind me in ${minutes} min`, options: { opensAppToForeground: false } },
      { identifier: DONE, buttonTitle: 'Done', options: { opensAppToForeground: false } },
    ]);
  } catch {
    // buttons are a nice-to-have: the reminder itself still shows
  }
}

async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

function titleFor(note: Note): string {
  const t = note.title.trim();
  if (t) return t;
  const first = note.body.trim().split('\n')[0];
  return first ? first.slice(0, 60) : 'Reminder';
}

/**
 * Schedules a notification at note.reminderAt. Returns its id, or null if nothing was scheduled
 * (time already passed, permission denied, unsupported platform). Never throws.
 */
export async function scheduleReminder(note: Note): Promise<string | null> {
  if (!supported || !note.reminderAt) return null;
  const when = new Date(note.reminderAt);
  if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now() + 5000) return null;
  try {
    await ensureChannel();
    if (!(await ensurePermission())) return null;
    await ensureCategory();
    return await schedule(note, when);
  } catch {
    return null;
  }
}

function schedule(note: Note, when: Date) {
  return Notifications.scheduleNotificationAsync({
    content: {
      title: titleFor(note),
      body: note.body.trim().slice(0, 120) || 'voiceNest reminder',
      data: { noteId: note.id },
      categoryIdentifier: CATEGORY_ID,
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
  });
}

// ---- snooze (and the "snoozed until" toast on Home) ----

export type Snoozed = { title: string; until: Date };
let snoozed: Snoozed | null = null;
const snoozeListeners = new Set<() => void>();
const setSnoozed = (v: Snoozed | null) => {
  snoozed = v;
  snoozeListeners.forEach((l) => l());
};

/** The last snooze, for Home's toast (01d). Call clearSnoozed() when the toast is gone. */
export function useSnoozed(): Snoozed | null {
  return useSyncExternalStore(
    (l) => {
      snoozeListeners.add(l);
      return () => snoozeListeners.delete(l);
    },
    () => snoozed,
  );
}
export const clearSnoozed = () => setSnoozed(null);

/** Remind again in N minutes. The saved reminder time stays as it was; only the notification id moves. */
async function snooze(noteId: string) {
  const note = await getNote(noteId);
  if (!note) return;
  const until = new Date(Date.now() + getSettings().snoozeMinutes * 60000);
  try {
    const id = await schedule(note, until);
    await updateNote(noteId, { reminderNotificationId: id }); // deleting / editing the note cancels the repeat
    setSnoozed({ title: titleFor(note), until });
  } catch {
    // could not schedule: nothing else to do
  }
}

export async function cancelReminder(notificationId: string): Promise<void> {
  if (!supported) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // Already fired or already cancelled: nothing to do.
  }
}

/**
 * Tapping a reminder opens /note/[id]; its Snooze / Done buttons are handled here too. Call this ONCE from the root layout, passing `true` only after
 * the database is ready (so the navigator exists on a cold start). Needs a one-line change in
 * _layout.tsx, which is shared: ask the group.
 */
export function useReminderTaps(enabled: boolean) {
  useEffect(() => {
    if (!supported || !enabled) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const noteId = response?.notification.request.content.data?.noteId;
      if (!response || typeof noteId !== 'string') return;
      Notifications.clearLastNotificationResponse();
      const action = response.actionIdentifier;
      if (action === SNOOZE || action === DONE) {
        void Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
        if (action === SNOOZE) void snooze(noteId);
        return;
      }
      router.push({ pathname: '/note/[id]', params: { id: noteId } });
    };
    open(Notifications.getLastNotificationResponse()); // app was closed when the user tapped
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);

  // Keep the Snooze button's "N min" in step with Settings.
  const { snoozeMinutes } = useSettings();
  useEffect(() => {
    if (supported) void ensureCategory(snoozeMinutes);
  }, [snoozeMinutes]);
}
