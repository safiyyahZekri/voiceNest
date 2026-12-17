// The two providers behind reminders for the web app, as interfaces (so tests use fakes):
// - Scheduler: holds a delivery until a time, then POSTs it to /api/v1/push (QStash).
// - Pusher: sends one Web Push notification to a browser (web-push + VAPID keys).
import type { PushSubscriptionJSON } from '../types';

/** What waits in the scheduler, and comes back to /api/v1/push at its time. */
export type Delivery = {
  /** The reminder id: the scheduler label, the same across hops. */
  id: string;
  subscription: PushSubscriptionJSON;
  /** The real reminder time (ISO). A far-off reminder hops: it's re-scheduled until this time is near. */
  at: string;
  title: string;
  body: string;
  noteId: string;
};

export interface Scheduler {
  /** Holds `delivery` until `notBefore`, then POSTs it (JSON) to /api/v1/push. Labelled with delivery.id. */
  schedule(delivery: Delivery, notBefore: Date): Promise<void>;
  /** Cancels whatever is waiting with this label. No error if nothing is. */
  cancel(id: string): Promise<void>;
  /** Throws if the request is not a genuine scheduler call for this body. */
  verify(rawBody: string, signature: string | null): Promise<void>;
}

export type PushPayload = { title: string; body: string; noteId: string };

export interface Pusher {
  /** 'gone' when the browser unsubscribed (the reminder can never be delivered). Throws on other failures. */
  send(subscription: PushSubscriptionJSON, payload: PushPayload): Promise<'sent' | 'gone'>;
}
