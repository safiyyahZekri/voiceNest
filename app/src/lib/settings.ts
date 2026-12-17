// The user's preferences (Settings screen, Figma 15), kept in memory and saved as one JSON row in the
// settings table. loadSettings() runs once at startup (root _layout) before anything renders, so the theme
// never flashes. Screens read with useSettings() and write with updateSettings(); every change re-renders
// the screens that read it.
import { useSyncExternalStore } from 'react';
import type { Appearance, ThemeName } from '@/theme';
import { getSetting, setSetting } from './db';

export type CalendarChoice = { id: string; title: string };

export type Settings = {
  theme: ThemeName;
  appearance: Appearance; // 'system' follows the phone
  /** "Remind me again" on a reminder notification. */
  snoozeMinutes: number;
  /** 'chime' = the VoiceNest sound (needs the APK), 'phone' = the phone's default notification sound. */
  reminderSound: 'chime' | 'phone';
  /** Calendar that reminders are added to, or null = off. */
  calendar: CalendarChoice | null;
  /** Governorate id for prayer times (lib/prayer-times.ts), asked the first time a note says "after Maghrib". */
  governorate: string | null;
  /** "After a prayer" means this many minutes after it. */
  prayerOffset: number;
  prayerToastShown: boolean;
  /** Split a recording where the user says "نوت جديدة" / "new note". */
  splitKeyword: boolean;
  /** Offer a split when the AI hears different topics (only if no keyword was said). */
  splitAI: boolean;
  /** The first-time "How should we split recordings?" question was answered. */
  splitAsked: boolean;
  /** Hide the mic (chosen on the welcome screen, changeable in Settings). */
  typingOnly: boolean;
  onboardingDone: boolean;
  /** The first-time tours were seen (Home 01e, Review and save 03g). Settings › Help › Show the tours again clears both. */
  homeTourDone: boolean;
  editTourDone: boolean;
};

export const DEFAULTS: Settings = {
  theme: 'moss',
  appearance: 'system',
  snoozeMinutes: 10,
  reminderSound: 'chime',
  calendar: null,
  governorate: null,
  prayerOffset: 15,
  prayerToastShown: false,
  splitKeyword: true,
  splitAI: true,
  splitAsked: false,
  typingOnly: false,
  onboardingDone: false,
  homeTourDone: false,
  editTourDone: false,
};

const KEY = 'settings.v1';
// Round 2 saved the onboarding choice under these keys: read them once so nobody sees the welcome screen again.
const OLD_DONE = 'onboarding.done';
const OLD_TYPING_ONLY = 'onboarding.typingOnly';

let current: Settings = DEFAULTS;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Call once at app start, before the first screen renders. Never throws (falls back to the defaults). */
export async function loadSettings(): Promise<Settings> {
  try {
    const raw = await getSetting(KEY);
    if (raw) {
      current = { ...DEFAULTS, ...(JSON.parse(raw) as Partial<Settings>) };
    } else {
      const [done, typing] = await Promise.all([getSetting(OLD_DONE), getSetting(OLD_TYPING_ONLY)]);
      current = { ...DEFAULTS, onboardingDone: done === '1', typingOnly: typing === '1' };
    }
  } catch {
    current = DEFAULTS;
  }
  emit();
  return current;
}

export const getSettings = (): Settings => current;

/** Changes some settings, saves them, and re-renders every reader. */
export async function updateSettings(patch: Partial<Settings>): Promise<void> {
  current = { ...current, ...patch };
  emit();
  await setSetting(KEY, JSON.stringify(current));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, getSettings);
}
