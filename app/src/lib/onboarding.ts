// Onboarding choice (Figma 00), saved in the settings table so it survives restarts. Owner: Person C.
import { useEffect, useState } from 'react';
import { getSetting, setSetting } from './db';

const DONE = 'onboarding.done';
const TYPING_ONLY = 'onboarding.typingOnly';

export type Onboarding = { done: boolean; typingOnly: boolean };

export async function getOnboarding(): Promise<Onboarding> {
  const [done, typingOnly] = await Promise.all([getSetting(DONE), getSetting(TYPING_ONLY)]);
  return { done: done === '1', typingOnly: typingOnly === '1' };
}

/** Called once, from the welcome screen. */
export async function finishOnboarding(typingOnly: boolean): Promise<void> {
  await setSetting(TYPING_ONLY, typingOnly ? '1' : '0');
  await setSetting(DONE, '1'); // last, so a crash in between shows the welcome screen again
}

/** null while loading. If reading fails, treat it as not onboarded (the welcome screen is harmless). */
export function useOnboarding(): Onboarding | null {
  const [state, setState] = useState<Onboarding | null>(null);
  useEffect(() => {
    let alive = true;
    getOnboarding().then(
      (s) => alive && setState(s),
      () => alive && setState({ done: false, typingOnly: false }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
