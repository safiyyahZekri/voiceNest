// "Ring as an alarm": hands the reminder to the phone's Clock app (Android SET_ALARM), so it rings with the
// phone's alarm sound and its own Stop / Snooze screen. The Clock app only takes an hour and minute, so an
// alarm works up to 24 h ahead; further away, the reminder stays a notification (Figma 03c8).
// Android can't cancel or move a Clock alarm from another app, so we tell the user when that matters.
import * as IntentLauncher from 'expo-intent-launcher';
import { Platform } from 'react-native';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Can this time be an alarm? (Android only, in the future, at most 24 h away.) */
export function alarmPossible(when: Date | null | undefined, now = Date.now()): boolean {
  if (Platform.OS !== 'android' || !when) return false;
  const ms = when.getTime() - now;
  return ms > 0 && ms <= DAY_MS;
}

/** The line under "Ring as an alarm": what it does, or why it can't be turned on for this time. */
export function alarmHint(when: Date | null | undefined, now = Date.now()): string {
  if (alarmPossible(when, now)) return 'Uses your phone’s Clock app.';
  if (when && when.getTime() > now) return 'Alarms work up to 24 h ahead, so this one will be a notification.';
  return 'Choose a time in the next 24 hours first.';
}

/** The note asks for an alarm ("alarm", "صحيني", "منبه"…), so "Ring as an alarm" starts ticked. */
export function asksForAlarm(text: string): boolean {
  return /\b(alarm|wake me|wake up)\b|منبه|منبّه|صحيني|صحّيني|اصحى|أصحى|الارم|ألارم/i.test(text);
}

/** Opens the Clock app with the alarm filled in (skipping its UI where the Clock app allows). Never throws. */
export async function setPhoneAlarm(when: Date, message: string): Promise<boolean> {
  if (!alarmPossible(when)) return false;
  try {
    await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', {
      extra: {
        'android.intent.extra.alarm.HOUR': when.getHours(),
        'android.intent.extra.alarm.MINUTES': when.getMinutes(),
        'android.intent.extra.alarm.MESSAGE': message.slice(0, 60) || 'VoiceNest',
        'android.intent.extra.alarm.SKIP_UI': true,
      },
    });
    return true;
  } catch {
    return false;
  }
}
