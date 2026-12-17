// Reminders for the web (iPhone home-screen) app. Safari can't schedule a notification on the phone, so:
// /reminders hands the reminder to the Scheduler → at its time the Scheduler calls /push → we send it with Web Push.
// The free scheduler holds a message at most 7 days, so a reminder further away "hops": it's held 6 days,
// and /push re-schedules it (same id/label, so cancel still finds it) until the real time is near.
// Stateless: everything a delivery needs travels inside the scheduled message.
import { randomUUID } from 'node:crypto';
import type { CancelReminderRequest, CancelReminderResponse, ScheduleReminderRequest, ScheduleReminderResponse } from '../types';
import type { Delivery, Pusher, Scheduler } from './ports';
import { QStashScheduler } from './qstash';
import { WebPusher } from './web-push';

export const HOP_MS = 6 * 86_400_000;
/** A delivery this close to its time (or late) is sent now, not hopped again. */
const SEND_WINDOW_MS = 60_000;

export const defaultScheduler = (): Scheduler => new QStashScheduler();
export const defaultPusher = (): Pusher => new WebPusher();

const holdUntil = (at: number, now: number) => new Date(Math.min(at, now + HOP_MS));

export async function scheduleReminder(
  req: ScheduleReminderRequest,
  scheduler = defaultScheduler(),
  now = Date.now(),
): Promise<ScheduleReminderResponse> {
  const delivery: Delivery = { id: `rem_${randomUUID().replace(/-/g, '')}`, ...req };
  await scheduler.schedule(delivery, holdUntil(Date.parse(req.at), now));
  return { id: delivery.id };
}

export async function cancelReminder(req: CancelReminderRequest, scheduler = defaultScheduler()): Promise<CancelReminderResponse> {
  await scheduler.cancel(req.id);
  return { cancelled: true };
}

export type DeliverResult = 'sent' | 'hopped' | 'gone';

/** Called by /push with a verified delivery: hop again if it's still far off, else notify. */
export async function deliver(
  d: Delivery,
  scheduler = defaultScheduler(),
  pusher = defaultPusher(),
  now = Date.now(),
): Promise<DeliverResult> {
  const at = Date.parse(d.at);
  if (at - now > SEND_WINDOW_MS) {
    await scheduler.schedule(d, holdUntil(at, now));
    return 'hopped';
  }
  return pusher.send(d.subscription, { title: d.title, body: d.body, noteId: d.noteId });
}
