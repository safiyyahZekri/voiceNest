// Local reminders. Owner: Person D.
// expo-notifications, LOCAL notifications only (these work in Expo Go on Android; push does not).
// Docs checked: https://docs.expo.dev/versions/v58.0.0/sdk/notifications/
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import type { Note } from './types';

const CHANNEL_ID = 'reminders';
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
    return await Notifications.scheduleNotificationAsync({
      content: {
        title: titleFor(note),
        body: note.body.trim().slice(0, 120) || 'voiceNest reminder',
        data: { noteId: note.id },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: when, channelId: CHANNEL_ID },
    });
  } catch {
    return null;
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
 * Tapping a reminder opens /note/[id]. Call this ONCE from the root layout, passing `true` only after
 * the database is ready (so the navigator exists on a cold start). Needs a one-line change in
 * _layout.tsx, which is shared: ask the group.
 */
export function useReminderTaps(enabled: boolean) {
  useEffect(() => {
    if (!supported || !enabled) return;
    const open = (response: Notifications.NotificationResponse | null) => {
      const noteId = response?.notification.request.content.data?.noteId;
      if (typeof noteId !== 'string') return;
      router.push({ pathname: '/note/[id]', params: { id: noteId } });
      Notifications.clearLastNotificationResponse();
    };
    open(Notifications.getLastNotificationResponse()); // app was closed when the user tapped
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [enabled]);
}
