// Onboarding choice (Figma 00b): done + typing-only, saved with the other settings (lib/settings.ts) so it
// survives restarts. Settings can turn typing-only on or off later.
import { updateSettings, useSettings } from './settings';

export type Onboarding = { done: boolean; typingOnly: boolean };

/** Called once, from the welcome screen. */
export function finishOnboarding(typingOnly: boolean): Promise<void> {
  return updateSettings({ typingOnly, onboardingDone: true });
}

/** Settings are loaded before the first screen renders, so this is never "loading". */
export function useOnboarding(): Onboarding {
  const s = useSettings();
  return { done: s.onboardingDone, typingOnly: s.typingOnly };
}
