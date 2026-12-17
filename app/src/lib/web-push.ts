// Web Push for the web (iPhone home-screen) app: the service worker (public/sw.js), notification
// permission, and the push subscription the server sends reminders to. Android/iOS apps never use this.
// iOS rules: only from the Home Screen icon (iOS 16.4+), and permission must be asked from a tap, so
// askForWebNotifications() is called at the very start of the reminder sheet's Done tap.
import { Platform } from 'react-native';
import { VAPID_PUBLIC_KEY } from './config';
import type { PushSubscriptionJSON } from './types';

/** True in a browser that can receive Web Push (on iPhone: only when opened from the Home Screen). */
export function webPushSupported(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null;

/** Registers public/sw.js once (it shows the notifications). Safe to call often; never throws. */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!webPushSupported()) return Promise.resolve(null);
  registration ??= navigator.serviceWorker
    .register('/sw.js')
    .then(() => navigator.serviceWorker.ready)
    .catch(() => null);
  return registration;
}

let asking: Promise<PushSubscriptionJSON | null> | null = null;

/**
 * Call SYNCHRONOUSLY inside a tap handler (iOS refuses a permission prompt that isn't from a tap).
 * Shows the prompt the first time, then subscribes; scheduleReminder waits for this to finish.
 */
export function askForWebNotifications(): void {
  if (!webPushSupported() || Notification.permission === 'denied') return;
  const permission: Promise<NotificationPermission> =
    Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
  asking = permission.then((p) => (p === 'granted' ? subscribe() : null)).catch(() => null);
}

/** Saving a note waits for this, so it gives up after 10 s (a slow push service must never block a save;
 *  processQueue schedules the reminder later). */
const SUBSCRIBE_TIMEOUT_MS = 10_000;

/** The subscription to send reminders to, or null (unsupported, not allowed, failed or too slow). Never throws. */
export function getWebPushSubscription(): Promise<PushSubscriptionJSON | null> {
  if (!webPushSupported()) return Promise.resolve(null);
  const find = async () => {
    if (asking) {
      const fromTap = await asking;
      if (fromTap) return fromTap;
    }
    if (Notification.permission !== 'granted') return null;
    return subscribe();
  };
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), SUBSCRIBE_TIMEOUT_MS));
  return Promise.race([find().catch(() => null), timeout]);
}

async function subscribe(): Promise<PushSubscriptionJSON | null> {
  const reg = await registerServiceWorker();
  if (!reg) return null;
  const key = base64UrlToBytes(VAPID_PUBLIC_KEY);
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe(); // made with an older server key: the server can't reach it any more
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } };
}

function base64UrlToBytes(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = (b64url + '='.repeat((4 - (b64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameKey(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
}

/** Tapping a reminder while the app is open: the service worker posts the note id here. */
export function onWebNotificationTap(open: (noteId: string) => void): () => void {
  if (!webPushSupported()) return () => {};
  const handler = (e: MessageEvent) => {
    if (e.data?.type === 'open-note' && typeof e.data.noteId === 'string') open(e.data.noteId);
  };
  navigator.serviceWorker.addEventListener('message', handler);
  return () => navigator.serviceWorker.removeEventListener('message', handler);
}
