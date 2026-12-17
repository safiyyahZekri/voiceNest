// The only place that knows where the backend lives.
// Set EXPO_PUBLIC_API_URL in app/.env.local (e.g. https://voicenest.vercel.app). No keys here, ever:
// EXPO_PUBLIC_ values are bundled into the app.
export const API_BASE_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') ?? '';

/** With no URL set, api.ts returns fake answers so everyone can work before the backend exists. */
export const USE_FAKE_API = API_BASE_URL === '';

/** Recordings are capped at about a minute. */
export const MAX_RECORDING_SECONDS = 60;

/** Default speech language until we add a setting. 'ar' also covers mixed Arabic/English. */
export const DEFAULT_SPEECH_LANGUAGE = 'ar' as const;

/** Web Push (iPhone web app reminders): the server's PUBLIC VAPID key. Public by design (browsers need it to
 *  subscribe); the private half lives only in the server's env. Change both together. */
export const VAPID_PUBLIC_KEY = 'BNQcX164U3ynl6RiZsK_wV7CJnG99z9BYV_6HY9uWBwqB6m3brH4v3pkPHqFVHHA8jrzJdee7Bay2756NCAyMow';
